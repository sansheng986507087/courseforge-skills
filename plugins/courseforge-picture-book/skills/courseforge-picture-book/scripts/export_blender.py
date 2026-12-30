"""Bake a Blender character into a checked, self-contained picture-book GLB."""

import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def executable(override=None):
    """An explicit executable must work; never silently replace the chosen version."""
    if override:
        binary = shutil.which(str(Path(override).expanduser()))
        if not binary:
            raise ValueError(f"无法执行指定的 Blender 程序 {override}")
        return binary
    binary = shutil.which("blender") or shutil.which("/Applications/Blender.app/Contents/MacOS/Blender")
    if not binary:
        raise ValueError("找不到 Blender。可以用 --blender 指定程序，或直接使用已有 GLB、二维关节动画。")
    return binary


def bake(source, target, mode):
    """Run inside a clean, non-interactive Blender process. Never save the source."""
    import bpy

    bpy.ops.wm.open_mainfile(filepath=source, load_ui=False, use_scripts=False)
    scene = mode == "scene"
    settings = dict(
        filepath=target, export_format="GLB", use_active_scene=True, use_visible=True,
        export_animation_mode=mode.upper(), export_animations=True, export_frame_range=scene,
        export_skins=True, export_force_sampling=True, export_frame_step=1,
        export_image_format="AUTO", export_yup=True,
    )
    # Some optional flags differ across Blender releases. Do not silently drop
    # the required animation mode: an Actions export is not a scene timeline.
    optional = dict(
        export_anim_scene_split_object=False, export_anim_slide_to_zero=True,
        export_draco_mesh_compression_enable=False, export_meshopt_compression_enable=False,
        export_gpu_instances=False, export_use_ktx_compression=False,
        export_lights=False, export_cameras=False,
    )
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    settings.update({k: v for k, v in optional.items() if k in props})
    if "FINISHED" not in bpy.ops.export_scene.gltf(**settings):
        raise RuntimeError("Blender 取消了 GLB 导出")


def export(source, target, mode="scene", blender=None):
    from mesh_asset import parse, performance

    if source.suffix.lower() != ".blend" or not source.is_file():
        raise ValueError(f"需要现有的 .blend 角色工程 {source}")
    if target.suffix.lower() != ".glb":
        raise ValueError("输出文件应以 .glb 结尾")
    if target.exists() or target.is_symlink():
        raise FileExistsError(f"输出已存在，请另选 GLB 文件名 {target}")
    binary = executable(blender)
    with tempfile.TemporaryDirectory(prefix="picture-book-glb-") as folder:
        scratch = Path(folder) / "actor.glb"
        cmd = [binary, "--background", "--factory-startup", "--disable-autoexec",
               "--python-exit-code", "1", "--python", str(Path(__file__).resolve()),
               "--", str(source.resolve()), str(scratch), mode]
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                encoding="utf-8", errors="replace")
        if result.returncode or not scratch.is_file():
            raise ValueError("Blender 导出失败\n" + result.stdout[-3000:])
        raw = scratch.read_bytes()

    names, visible, clips = parse(raw)
    if not clips:
        raise ValueError("没有动画片段，请检查当前场景中的骨架和动作")
    report = {"file": str(target), "clips": dict(enumerate(clips)),
              "nodes": {i: names[i] for i in sorted(visible)}}
    if mode == "scene":
        if len(clips) != 1:
            raise ValueError("整段表演需要合并为一个片段，请检查 Blender 的场景动画导出设置")
        report["performance"] = performance(raw, 0)
    target.parent.mkdir(exist_ok=True, parents=True)
    with target.open("xb") as out:
        out.write(raw)
    return report


def main():
    parser = argparse.ArgumentParser(description="从 Blender 工程导出动画 GLB，校验并列出片段与节点")
    parser.add_argument("source", type=Path, help="输入的 .blend 角色工程")
    parser.add_argument("target", type=Path, help="新的 .glb 文件，放到书稿目录内")
    parser.add_argument("--mode", choices=("scene", "actions"), default="scene",
                        help="scene 烘焙整段蒙皮表演，actions 导出独立动作")
    parser.add_argument("--blender", help="Blender 可执行文件路径")
    args = parser.parse_args()
    try:
        report = export(args.source, args.target, args.mode, args.blender)
    except (OSError, ValueError, TypeError, OverflowError) as exc:
        parser.exit(1, f"{exc}\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    if "bpy" in sys.modules and "--" in sys.argv:
        bake(*sys.argv[sys.argv.index("--") + 1:])
    else:
        main()

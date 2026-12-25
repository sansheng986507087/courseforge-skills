"use strict";
const model = {
  viewBox: "0 0 760 430",
  label: "面积",
  unit: "cm²",
  inputs: {
    base:   { label: "底", unit: "cm" },
    height: { label: "高", unit: "cm" },
    shift:  { label: "上边右移", unit: "cm", warm: true }
  },
  actions: ["剪拼成长方形", "拼回原图"],
  duration: 1220,
  evaluate({base: b, height: h, shift: s}) {
    const value = b * h;
    return {
      value,
      formula: `底 × 高 = ${b} × ${h}`,
      summary: `底 ${b}、高 ${h}、右移 ${s} cm，面积 ${value} cm²`,
      description: `底 ${b} 厘米，高 ${h} 厘米，上边向右偏移 ${s} 厘米，面积 ${value} 平方厘米`,
      fixed: s ? "" : "已是长方形"
    };
  },
  explain({base: b, height: h, shift: s}, progress, saved) {
    if (!s) return "上边没有偏移，图形是长方形。试着只移动上边，看看高有没有变。";
    if (progress === 1) return `左边的三角形向右平移 ${b} cm，恰好补上了缺口。没有重叠，也没有空隙，面积仍是 ${b * h} cm²。`;
    if (progress > 0) return "沿虚线剪下三角形，平移时它的形状和大小都不变。";
    if (saved && saved.base === b && saved.height === h && saved.shift !== s) {
      return "只改变倾斜程度，底和高都没变。再把两部分拼成长方形，想想为什么面积相同。";
    }
    return "拖动圆点调整图形。虚线表示高，它和底垂直。试试沿虚线剪开，能拼出什么？";
  },
  draw({base: b, height: h, shift: s}, p, saved, ranges) {
    // Keep the same scale and origin for every allowed state and the comparison outline.
    const maxWidth = ranges.base[2] + ranges.shift[2], maxHeight = ranges.height[2];
    const unit = Math.min(570 / maxWidth, 279 / maxHeight);
    const x = (760 - maxWidth * unit) / 2, y = (430 + maxHeight * unit) / 2;
    const width = b * unit, dx = s * unit, top = y - h * unit;
    const cut = x + dx, right = cut + width, bottomRight = x + width;
    const green = "#166b5c", brown = "#ae4e27";
    const body = `${cut},${top} ${right},${top} ${bottomRight},${y} ${cut},${y}`;
    const triangle = `${x},${y} ${cut},${top} ${cut},${y}`;
    const corner = Math.min(18, unit * .41);
    function dimension(x1, y1, x2, y2, color) {
      const tick = x1 === x2 ? "m-7 0h14" : "m0 -7v14";
      return `<path stroke="${color}" stroke-width="2.2" d="M${x1} ${y1}L${x2} ${y2}M${x1} ${y1}${tick}M${x2} ${y2}${tick}"/>`;
    }
    function handle(x, y, key, vertical = false) {
      const color = key === "shift" ? brown : green;
      return `<g transform="translate(${x} ${y}) rotate(${vertical ? 90 : 0})" pointer-events="none">
        <circle r="15" fill="#fffff9" stroke="${color}" stroke-width="3"/>
        <path d="M-3-5-8 0-3 5M3-5 8 0 3 5" stroke="${color}" stroke-width="2.8" fill="none"/>
        <circle r="27" fill="transparent" data-handle="${key}" data-axis="${vertical ? "y" : "x"}" data-step="${vertical ? -unit : unit}"/></g>`;
    }
    let ghost = "";
    if (saved) {
      const oldTop = y - saved.height * unit, oldWidth = saved.base * unit, oldX = x + saved.shift * unit;
      ghost = `<polygon points="${x},${y} ${oldX},${oldTop} ${oldX + oldWidth},${oldTop} ${x + oldWidth},${y}"
        fill="none" stroke="#596897" stroke-width="3.5" stroke-dasharray="9 7"/>`;
    }
    const slide = p * width;
    const baseX = x + p * dx;
    const bottom = y + 30;
    const arrow = Math.min(27, width / 6);
    return `<defs>
      <pattern id="grid" patternUnits="userSpaceOnUse" width="${unit}" height="${unit}" x="${x}" y="${y}">
        <path d="M0 ${unit}V0H${unit}" stroke="#dadbc7" stroke-width="2" fill="none"/>
      </pattern>
      <pattern id="hatch" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(32)">
        <path d="M0 0V12" stroke="#a64a26" stroke-width="2" opacity=".4"/>
      </pattern>
    </defs>
    <rect width="760" height="430" fill="url(#grid)"/>
    <g stroke-linejoin="round">
      <polygon points="${body}" fill="#74cfb8" fill-opacity=".65" stroke="${green}" stroke-width="4"/>
      ${s ? `<g transform="translate(${slide} 0)">
        <polygon points="${triangle}" fill="#ffb07f" fill-opacity=".9" stroke="${brown}" stroke-width="4"/>
        <polygon points="${triangle}" fill="url(#hatch)"/>
      </g>` : ""}
      ${ghost}
      <path d="M${cut} ${top}V${y}" fill="none" stroke="#fffdf5" stroke-width="6"/>
      <path d="M${cut} ${top}V${y}" fill="none" stroke="#284e48" stroke-width="3" stroke-dasharray="8 5"/>
      <path d="M${cut} ${y - corner}h${corner}v${corner}" stroke="#284e48" stroke-width="2.5" fill="none"/>
      ${p > 0 && p < 1 ? `<path d="M${cut + arrow} ${(top+y)/2}H${right - arrow}m-14 -12 14 12-14 12"
        fill="none" stroke="${green}" stroke-width="5" stroke-linecap="round"/>` : ""}
    </g>
    ${dimension(baseX, bottom, baseX + width, bottom, green)}
    <text class="label" x="${baseX + width/2}" y="${bottom + 32}" text-anchor="middle">底 ${b}</text>
    ${dimension(right+23, top, right+23, y, green)}
    <text class="label" x="${right+34}" y="${(top + y)/2 + 9}">高 ${h}</text>
    ${p === 0 ? `${dimension(x, top-30, cut, top-30, brown)}
      <text class="label warm" text-anchor="middle" x="${x + dx/2}" y="${top - 44}">右移 ${s}</text>
      ${handle(bottomRight, y, "base")}
      ${handle(right, top, "height", true)}
      ${handle(cut, top, "shift")}` : ""}
    `;
  }
};

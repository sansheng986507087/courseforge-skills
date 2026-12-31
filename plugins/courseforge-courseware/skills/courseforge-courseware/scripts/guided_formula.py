"""Compile arithmetic data for the offline guided experiment graph."""
import ast
import itertools
import math
import operator
import re


_BINARY = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/", ast.Pow: "**"}
_OPS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "/": operator.truediv,
        "**": math.pow, "neg": operator.neg}
_FUNCTIONS = {"sqrt": math.sqrt, "abs": abs, "log": math.log, "log10": math.log10,
              "exp": math.exp, "sin": math.sin, "cos": math.cos, "tan": math.tan,
              "asin": math.asin, "acos": math.acos, "atan": math.atan, "min": min, "max": max}
_RESERVED = {"pi", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty",
             "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", *_FUNCTIONS}


def _number(value, name):
    if type(value) not in (int, float) or not -1e12 <= value <= 1e12:
        raise ValueError(f"{name} 需为绝对值不超过 10¹² 的有限数，请检查定义域或调整单位")
    return value


def _parse(text, available):
    if not isinstance(text, str) or not re.fullmatch(r"[A-Za-z0-9_+().*/ ,\-]{1,140}", text):
        raise ValueError("expr 仅接受 1 至 140 字符的单行算式，乘方用 **")
    try:
        root = ast.parse(text.strip(), mode="eval").body
    except (SyntaxError, ValueError, RecursionError):
        raise ValueError("expr 算式语法错误") from None
    if sum(1 for _ in ast.walk(root)) > 96:
        raise ValueError("请把长算式拆成多个结果量")

    def convert(node):
        if isinstance(node, ast.Constant):
            return _number(node.value, "常数")
        if isinstance(node, ast.Name):
            if node.id == "pi":
                return math.pi
            if node.id not in available:
                raise ValueError(f"算式中引用未定义的量 {node.id}")
            return node.id
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            arg = convert(node.operand)
            return arg if isinstance(node.op, ast.UAdd) else ["neg", arg]
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY:
            return [_BINARY[type(node.op)], convert(node.left), convert(node.right)]
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            fn = node.func.id
            if fn in _FUNCTIONS and not node.keywords and len(node.args) == (2 if fn in ("min", "max") else 1):
                return [fn, *(convert(arg) for arg in node.args)]
        raise ValueError("算式中包含不支持的符号、函数或参数个数")
    return convert(root)


def _read(tree, values):
    if isinstance(tree, str):
        return values[tree]
    if not isinstance(tree, list):
        return float(tree)
    op = tree[0]
    fn = _OPS.get(op) or _FUNCTIONS[op]
    args = [_read(arg, values) for arg in tree[1:]]
    if op == "tan" and abs(math.cos(args[0])) < 1e-12:
        raise ValueError("正切在此角度无定义")
    return _number(fn(*args), "算式中间值")


def measure(compiled, params):
    """Re-use the compiled trees for chapter endpoints and preflight probes."""
    values, out = dict(params), {}
    for item in compiled["outputs"]:
        key = item["key"]
        try:
            values[key] = out[key] = _read(item["tree"], values)
        except (ArithmeticError, ValueError, KeyError) as exc:
            state = "，".join(f"{k}={v:.8g}" for k, v in params.items())
            raise ValueError(f"{key} 在 {state} 时无法计算，请检查定义域、除数和单位") from exc
    return out


def _dependencies(tree):
    if isinstance(tree, str):
        return {tree}
    if not isinstance(tree, list):
        return set()
    return set().union(*(_dependencies(arg) for arg in tree[1:]))


def _probe(compiled, controls):
    # Include simultaneous extremes and the centre, then vary each input separately.
    params = {c["key"]: c["value"] for c in controls}
    extent = [math.inf, -math.inf]

    def include(state):
        y = measure(compiled, state)[compiled["y"]]
        extent[0] = min(extent[0], y)
        extent[1] = max(extent[1], y)

    choices = [(c["value"], c["min"], c["max"], (c["min"] + c["max"]) / 2)
               for c in controls]
    for values in itertools.product(*(set(group) for group in choices)):
        include(dict(zip(params, values)))
    for c in controls:
        lo, hi, step = c["min"], c["max"], c["step"]
        count = (hi - lo) / step
        for i in range(1, 128):
            include({**params, c["key"]: lo + (hi - lo) * i / 128})
        if count < 512:
            for i in range(1, math.ceil(count)):
                include({**params, c["key"]: min(hi, lo + i * step)})
    return extent


def compile_config(config, controls):
    """Validate the declarative graph. No AST objects or executable source leave Python."""
    if not isinstance(config, dict) or set(config) != {"outputs", "x", "y"}:
        raise ValueError("formula 的 config 需提供 outputs、x、y")
    items, x, y = config["outputs"], config["x"], config["y"]
    if not isinstance(items, list) or not 1 <= len(items) <= 3:
        raise ValueError("formula 需要 1 至 3 个输出量")
    inputs = {c["key"] for c in controls}
    if inputs & _RESERVED:
        raise ValueError("输入键不能使用 pi、保留字或函数名")
    if not isinstance(x, str) or x not in inputs:
        raise ValueError("x 请选择输入量的 key")
    outputs, deps = [], {name: {name} for name in inputs}
    columns = {(c["label"], c["unit"]) for c in controls}
    if len(columns) != len(controls):
        raise ValueError("输入量同名且同单位，无法区分记录列")
    required = {"key", "label", "unit", "expr"}
    for item in items:
        if not isinstance(item, dict) or not required <= item.keys() <= required | {"digits"}:
            raise ValueError("每个输出量需指定 key、label、unit、expr，可选 digits")
        name, digits = item["key"], item.get("digits", 2)
        if (not isinstance(name, str) or not re.fullmatch(r"[a-z][a-zA-Z0-9_]{0,19}", name)
                or name in deps or name in _RESERVED):
            raise ValueError("输出键需小写字母开头，后接字母、数字或下划线，限 20 位，不可重复或使用保留名")
        for field in ("label", "unit"):
            s = item[field]
            if (not isinstance(s, str) or len(s) > 8 or not s.isprintable()
                    or (field == "label" and not s.strip())):
                raise ValueError(f"{name} 的 {field} 请使用不超过 8 个字符的单行文本")
        column = item["label"], item["unit"]
        if column in columns:
            raise ValueError(f"{name} 同其他量同名且同单位，无法区分记录列")
        columns.add(column)
        if type(digits) is not int or not 0 <= digits <= 6:
            raise ValueError("digits 需为 0 至 6 的整数")
        tree = _parse(item["expr"], deps)
        deps[name] = set().union(*(deps[key] for key in _dependencies(tree)))
        outputs.append({**item, "tree": tree, "digits": digits})
    if not isinstance(y, str) or y not in deps or y in inputs or x not in deps[y]:
        raise ValueError("y 请选择直接或间接引用 x 的输出量 key")
    unused = inputs.difference(*(deps[item["key"]] for item in items))
    if unused:
        raise ValueError("下列输入未参与计算，请检查算式：" + "、".join(sorted(unused)))
    compiled = {"outputs": outputs, "x": x, "y": y}
    compiled["extent"] = _probe(compiled, controls)
    return compiled

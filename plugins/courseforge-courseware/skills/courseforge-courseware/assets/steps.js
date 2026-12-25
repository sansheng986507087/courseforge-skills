"use strict";
const model = {
  viewBox: "0 0 760 430",
  label: "全程",
  unit: "m",
  inputs: {
    count: { label: "段数", unit: "段" },
    stride: { label: "每段", unit: "m", warm: true }
  },
  actions: ["分段走一遍", "回到起点"],
  duration: 3000,
  evaluate({count, stride}) {
    const value = count * stride;
    return {
      value,
      formula: `段数 × 段长 = ${count} × ${stride}`,
      summary: `${count} 段，每段 ${stride} m，共 ${value} m`,
      description: `${count} 段等长的路，每段 ${stride} 米，全程 ${value} 米`
    };
  },
  explain({count, stride}, progress, saved) {
    if (progress === 1) return `走完 ${count} 段，每段 ${stride} 米，一共走了 ${count * stride} 米。`;
    if (saved) return "虚线表示保存的全程。试着改变段数和段长，让两条路的终点对齐。";
    return "每个色块代表一段路。数一数有几段，每段一样长吗？";
  },
  draw({count, stride}, p, saved, ranges) {
    const unit = 604 / (ranges.count[2] * ranges.stride[2]);
    const step = stride * unit, width = count * step, x = 78;
    const extent = Math.min(1, p * 1.02) * count;
    const fraction = extent % 1;
    const blocks = Array.from({length: count}, (_, i) => `
      <rect x="${x + i * step}" y="220" width="${step}" height="58"
        fill="${i % 2 ? "#f4a66a" : "#4faa95"}" stroke="#faf8ed" stroke-width="2"/>
      ${step > 38 ? `<text x="${x + (i + .5) * step}" y="258" text-anchor="middle">${i+1}</text>` : ""}`).join("");
    const pathWidth = saved ? saved.count * saved.stride * unit : 0;
    return `<text x="78" y="61">每段 ${stride} 米 · 共 ${count} 段</text>
      <path d="M78 201H682" stroke="#d5d7c6" stroke-width="4" stroke-linecap="round"/>
      <path d="M78 201h${width * p}" stroke="#197965" stroke-width="7" stroke-linecap="round"/>
      <g transform="translate(${x + width * p} ${178 - 44 * Math.sin(Math.PI * fraction)})">
        <circle r="23" fill="#ffae61" stroke="#964e1a" stroke-width="3"/>
        <circle cx="-6" cy="-4" r="3"/><circle cx="8" cy="-4" r="3"/>
        <path d="M-6 5q6 9 13 0" fill="none" stroke="currentColor" stroke-width="3"/>
      </g>
      ${blocks}
      <text x="${x + width / 2}" y="317" text-anchor="middle">${count * stride} 米</text>
      ${saved ? `<path d="M78 350h${pathWidth}" stroke="#606da4" stroke-width="5" stroke-dasharray="9 6"/>
        <circle cx="${x + pathWidth}" cy="350" r="6" fill="#606da4"/>
        <text x="${x + pathWidth/2}" y="390" text-anchor="middle">${saved.count * saved.stride} 米</text>` : ""}`;
  }
};

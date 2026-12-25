(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('model').textContent);
  const scale = 10 ** data.digits;
  const format = ticks => (ticks / scale).toFixed(data.digits);
  const measure = ticks => ticks === null ? '缺测' : format(ticks) + ' ' + data.unit;
  const make = (tag, text, css) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) node.className = css;
    return node;
  };
  const valid = row => row.ticks !== null;
  const audio = data.rows.every(r=>r.clips);
  const groups = Array.from(new Set(data.rows.map(r => r.group)));
  let visible, measured, selected, largest = true;

  $('audience').textContent = data.audience + '读图练习';
  const unitName = data.itemName === '一项' ? '项' : data.itemName;
  const count = data.rows.length + ' ' + unitName;
  const cover = audio ? count + '，共 ' + data.rows.reduce((n,r)=>n+r.clips.length,0) + ' 段录音' : count;
  $('source').textContent = '数据来自' + data.source;
  $('scope').textContent = cover;
  $('period').textContent = data.period;
  $('method').textContent = data.method;
  $('note').textContent = '横轴从 0 开始，筛选时刻度保持不变。按表中显示的数值比较。缺测的项目不参与比较。';
  $('legend').textContent = $('column').textContent = data.measure + '（' + data.unit + '）';
  $('group').add(new Option('全部分组', ''));
  groups.forEach((name,i) => $('group').add(new Option(name, String(i))));
  const max = Math.max(0, ...data.rows.filter(valid).map(r=>r.ticks));
  const power = 10 ** Math.floor(Math.log10(Math.max(1, max / 5)));
  const step = [1,2,2.5,5,10].map(s=>Math.ceil(s*power)).find(s=>s*5>=max);
  const upper = step * 5;
  for (let i=0; i<=5; i++) {
    const n = i * step / scale;
    const tick = make('span', String(n));
    tick.style.left = (i * 20) + '%';
    $('ticks').append(tick);
  }
  function sizeTicks() {
    const ticks = Array.from($('ticks').children);
    for (const t of ticks) t.hidden = false;
    const occupied = Math.max(...ticks.map(t=>t.getBoundingClientRect().width));
    if (occupied * 5 + 16 > $('ticks').clientWidth) {
      for (const tick of ticks.slice(1,-1)) tick.hidden = true;
      ticks[0].style.transform = 'none';
      ticks[5].style.transform = 'translateX(-100%)';
    } else {
      for (const t of ticks) t.style.transform = '';
    }
  }
  function showClips(item) {
    $('clips').replaceChildren();
    if (!item?.clips) return;
    const details = make('details'), list = make('ol');
    details.append(make('summary', '逐段查看（' + item.clips.length + ' 段）'), list);
    item.clips.forEach((clip,i)=>{
      const line=make('li');
      line.append(make('span', '第 ' + (i+1) + ' 段　' + clip.frames + ' ÷ ' + clip.rate),
                  make('span', measure(clip.ticks)));
      list.append(line);
    });
    details.append(make('p', '帧数 ÷ 每秒帧数 = 秒数。先合计原始时长，再按表中精度显示。'));
    $('clips').append(details);
  }
  function check(item) {
    selected = item;
    const best = measured.length
      ? (largest ? Math.max : Math.min)(...measured.map(r=>r.ticks)) : null;
    const word = audio ? (largest ? '最长' : '最短') : (largest ? '最大' : '最小');
    const enough = measured.length > 1;
    $('switch').disabled = !enough;
    $('question').textContent = enough ? '哪' + data.itemName + '的' + (audio ? '录音' : data.measure) + word + '？' : '看看这个分组的数据';
    $('switch').textContent = audio ? (largest ? '改找最短的' : '改找最长的') : (largest ? '改找最小值' : '改找最大值');
    $('readout').textContent = item ? item.label+'　'+measure(item.ticks) :
       (measured.length ? '点一条横条，读出它的数值。' : '这个分组没有可读的数值。');
    const message = $('feedback');
    message.dataset.state = '';
    if (!enough) {
      message.textContent = measured.length ? '只有一个读数。换个分组再比较吧。' : '这个分组全部缺测。换个分组吧。';
    } else if (!item) {
      message.textContent = '比较横条的长短，再点选你的答案。';
    } else {
      const right = item.ticks === best;
      const ties = measured.filter(r=>r.ticks===best).length;
      message.dataset.state = right ? 'good' : 'try';
      const start = item.label + (audio ? '的录音有 ' : '是 ') + measure(item.ticks) + '。';
      message.textContent = right
        ? start + '答对了！' + (ties>1 ? '有 '+ties+' 项并列'+word+'。' : (audio ? '它的录音' : '它的数值')+word+'。')
        : start + '再找找看，还有比它更' + (largest?'长':'短') + '的横条。';
    }
    Array.from($('bars').children).forEach((bar,i)=>{
      bar.setAttribute('aria-pressed',String(visible[i]===item));
      $('values').children[i].setAttribute('aria-current',String(visible[i]===item));
    });
    showClips(item);
  }
  function render() {
    const group = $('group').value;
    visible = data.rows.filter(row=>group==='' || row.group===groups[Number(group)]);
    const sort = $('sort').value;
    if (sort !== 'source') visible.sort((a,b)=> {
      if (!valid(a) || !valid(b)) return Number(valid(b))-Number(valid(a));
      return (a.ticks-b.ticks) * (sort==='asc'?1:-1);
    });
    measured = visible.filter(valid);
    const missing = visible.length - measured.length;
    const scope = group === '' ? '全部分组' : groups[Number(group)];
    $('caption').textContent = scope + '，' + $('sort').selectedOptions[0].textContent;
    $('table-count').textContent = visible.length + ' ' + unitName;
    const total = audio ? '共 ' + visible.reduce((n, r)=>n+r.clips.length,0) + ' 段录音，合计 ' +
      measure(visible.reduce((n,r)=>n+r.ticks,0)) + '。' :
      '当前共 ' + visible.length + ' 项，' + measured.length + ' 项有读数。' +
      (missing ? '缺测 '+missing+' 项。' : '');
    $('overview').textContent = total +
      (measured.length>1 ? (audio?'最长和最短的录音相差 ':'最大值与最小值相差 ') + measure(
        Math.max(...measured.map(r=>r.ticks))-Math.min(...measured.map(r=>r.ticks))) + '。' : '');
    $('bars').replaceChildren();
    $('values').replaceChildren();
    for (const row of visible) {
      const button=make('button',undefined,'bar');
      const track=make('span',undefined,'track');
      const length=make('span',undefined,'fill');
      button.disabled=!valid(row);
      button.setAttribute('aria-label', row.label+'，'+measure(row.ticks));
      if (valid(row)) {
        length.style.width=(100 * row.ticks / upper)+'%';
        track.append(length);
      }
      button.append(make('span',row.label,'name'), track,
                    make('span',valid(row)?format(row.ticks):'缺测','number'));
      button.addEventListener('click',()=>check(row));
      $('bars').append(button);
      const tr = make('tr'), head=make('th',row.label);
      head.scope = 'row';
      tr.append(head, make('td',row.group), make('td',valid(row)?format(row.ticks):'缺测'));
      $('values').append(tr);
    }
    check(visible.includes(selected)?selected:null);
    sizeTicks();
  }
  $('group').addEventListener('change',()=>{selected = null; render()});
  $('sort').addEventListener('change',render);
  $('switch').addEventListener('click',()=>{largest=!largest;check(null)});
  $('reset').addEventListener('click',()=>{
    $('group').value = '';
    $('sort').value = 'source';
    $('details').open = false;
    largest = true;
    selected = null;
    render();
  });
  window.addEventListener('resize',sizeTicks);
  render();
})();

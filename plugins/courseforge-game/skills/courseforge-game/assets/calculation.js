'use strict';
const {target, levels, practice} = JSON.parse(document.getElementById('lesson').textContent);
const byId = id => document.getElementById(id);
const cards = byId('cards'), ops = Array.from(document.querySelectorAll('[data-op]'));
const colors = ['#a8d9ff','#ffca88','#a7eacc','#dbcaff'];
const signs = ['×','+','−','÷'];
let deck, original, historySteps, selected, operator;
let round = 0, score = 0, earned = false;
const used = new Set();
// 所有牌面都是非负整数。求解与实际出牌使用同一组规则。
function evaluate(a, sign, b) {
  if (sign === '+') return a + b;
  if (sign === '×') return a * b;
  if (sign === '−') return a >= b ? a - b : null;
  if (sign === '÷') return b !== 0 && a % b === 0 ? a / b : null;
  return null;
}
function merge(values, i, j, value) {
  const result = values.slice();
  result[i] = value;
  result.splice(j, 1);
  return result;
}
// 逐步试完所有可能的两张牌，返回一条能到目标值的路径。不可行时返回 null。
function solve(values, missed = new Set()) {
  if (values.length === 1) return values[0] === target ? [] : null;
  const key = values.slice().sort((a,b)=>a-b).join(',');
  if (missed.has(key)) return null;
  for (const sign of signs) for (let i=0;i<values.length;i++) for (let j=0;j<values.length;j++) {
    if (i === j || ((sign === '+' || sign === '×') && i > j)) continue;
    const a = values[i], b = values[j], value = evaluate(a, sign, b);
    if (value === null) continue;
    const rest = solve(merge(values,i,j,value),missed);
    if (rest) return [{a,sign,b},...rest];
  }
  missed.add(key);
  return null;
}
function newNumbers() {
  const index = round - 1;
  if (index < levels.length || !practice) return levels[index % levels.length];
  // Generated hands must obey the same rules and have a solution. A short
  // authored bank remains usable even if a random source repeats forever.
  for (let attempt = 0; attempt < 40; attempt++) {
    const values = Array.from({length:4},()=>1 + Math.floor(Math.random()*9));
    if (!used.has(values.slice().sort().join(',')) && solve(values)) return values;
  }
  return levels[index % levels.length];
}
function nextRound() {
  round++;
  earned = false;
  original = newNumbers().map((n,i)=>({n,color:colors[i]}));
  used.add(original.map(c=>c.n).sort().join(','));
  if (used.size > 40) used.delete(used.values().next().value);
  restart();
}
function restart() {
  deck = original.slice();
  historySteps = [];
  clearChoice();
  draw();
  tell(earned ? '这题已经得星了，再试一种算法吧！' : '从哪张牌开始？先点一个数吧。');
}
function tell(message,kind='') {
  byId('msg').textContent = message;
  byId('feedback').dataset.kind = kind;
}
function clearChoice() { selected = null; operator = ''; }
function syncChoice() {
  Array.from(cards.children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i === selected)));
  ops.forEach(button=>{
    button.disabled = selected === null;
    button.setAttribute('aria-pressed',String(button.dataset.op === operator));
  });
  byId('cancel').hidden = selected === null;
}
function draw() {
  const finished = deck.length === 1, won = finished && deck[0].n === target;
  cards.style.setProperty('--left',deck.length);
  cards.replaceChildren();
  deck.forEach((card,i)=>{
    const button = document.createElement('button');
    button.className = 'number' + (won ? ' win' : '');
    button.textContent = card.n;
    button.setAttribute('aria-label','第'+(i+1)+'张牌，数字'+card.n);
    button.style.setProperty('--card', card.color);
    button.dataset.digits = String(card.n).length;
    button.disabled = finished;
    button.onclick = ()=>chooseCard(i);
    cards.append(button);
  });
  byId('steps').replaceChildren();
  for (let k=0;k<3;k++) {
    const li = document.createElement('li');
    li.textContent = historySteps[k]?.text || '第 '+(k+1)+' 步';
    if (!historySteps[k]) li.className='empty';
    byId('steps').append(li);
  }
  byId('count').textContent = '已拼成 '+score+' 题';
  byId('round').textContent = '第 '+round+' 题';
  byId('progress').textContent = '已算 '+historySteps.length+' / 3 步';
  byId('undo').disabled = !historySteps.length;
  byId('hint').disabled = won;
  byId('next').textContent = won ? '下一题' : '换一题';
  syncChoice();
}
function focusCard() { cards.firstElementChild.focus({preventScroll:true}); }
function cancel() {
  clearChoice();
  syncChoice();
  tell('已取消。选一张牌再试试。');
  focusCard();
}
function chooseCard(i) {
  if (selected === i) return cancel();
  if (!operator) {
    selected = i;
    syncChoice();
    tell('选中了 '+deck[i].n+'，接下来用哪个运算符？');
    return;
  }
  const a = deck[selected].n, b = deck[i].n, result = evaluate(a,operator,b);
  if (result === null) {
    const why = operator === '−' ? a+' 比 '+b+' 小，换个顺序就不会得到负数了。'
      : b === 0 ? '0 不能作除数。换个数或运算符吧。' : a+' 除以 '+b+' 得不到整数，试试别的运算。';
    tell(why,'bad');
    return;
  }
  const text = a+' '+operator+' '+b+' = '+result;
  historySteps.push({before:deck,text});
  deck = merge(deck,selected,i,{n:result,color:deck[selected].color});
  clearChoice();
  if (deck.length === 1 && result === target) {
    tell(earned ? '又拼成了！试试下一题吧。' : '拼成 '+target+' 了！你得到一颗星。','good');
    if (!earned) score++;
    earned = true;
  } else if (deck.length === 1) {
    tell('最后是 '+result+'，比 '+target+' '+(result<target?'小 ':'大 ')+Math.abs(result-target)+'。撤销一步，换个算法吧。','bad');
  } else if (!solve(deck.map(c=>c.n))) {
    tell('这一步算对了，但剩下的牌拼不出 '+target+'。试试撤销。','bad');
  } else {
    tell(text+'。'+(result === target ? '还有牌没用完哦。' : '还剩 '+deck.length+' 张牌，接着拼！'),'good');
  }
  draw();
  if (deck.length>1) focusCard();
  else byId(result === target ? 'next' : 'undo').focus({preventScroll:true});
}
function chooseOp(sign) {
  if (selected === null) return;
  operator = sign;
  syncChoice();
  tell(deck[selected].n+' '+sign+' ？  选另一张牌。');
  cards.children[selected === 0 ? 1 : 0].focus({preventScroll:true});
}
ops.forEach(button=>button.onclick = ()=>chooseOp(button.dataset.op));
byId('cancel').onclick = cancel;
byId('undo').onclick = ()=>{
  if (!historySteps.length) return;
  deck = historySteps.pop().before;
  clearChoice(); draw(); focusCard();
  tell('已撤销上一步，换个算法试试。');
};
byId('reset').onclick = ()=>{ restart(); focusCard(); };
// One double tap should not advance and then skip the newly opened hand.
// Keyboard/assistive activations can have detail 0 and do not need a timer.
let lastPointerAdvance = -Infinity;
byId('next').onclick = event => {
  if (event.detail > 0 || event.pointerType) {
    if (event.detail > 1 || event.timeStamp - lastPointerAdvance < 350) return;
    lastPointerAdvance = event.timeStamp;
  }
  nextRound();
  focusCard();
};
byId('hint').onclick = ()=>{
  const path = solve(deck.map(c=>c.n));
  clearChoice(); syncChoice();
  if (!path) {
    tell('从这里走不通。先撤销一步，再点提示。','tip');
    byId('undo').focus({preventScroll:true});
  } else if (path.length) {
    const {a,sign,b} = path[0];
    tell('试着先算 '+a+' '+sign+' '+b+'，结果是多少？','tip');
    focusCard();
  }
};
document.addEventListener('keydown',event=>{
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || selected === null) return;
  if (event.key === 'Escape') {event.preventDefault();cancel();return}
  const sign = ({'+':'+','-':'−','*':'×','/':'÷'})[event.key];
  if (sign) { event.preventDefault(); chooseOp(sign); }
});
nextRound();

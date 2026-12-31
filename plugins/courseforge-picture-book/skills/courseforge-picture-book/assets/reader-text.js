/* One canvas compositor for the paper, the spoken phrase and the transcript.
   Keep offsets in UTF-16, the units used by the narration compiler. */
(function(root){
  'use strict';
  const cjk='"Kaiti SC",STKaiti,KaiTi,"Noto Serif CJK SC","Songti SC",serif';
  const latin='Georgia,"Iowan Old Style","Times New Roman",serif';
  const measure=document.createElement('canvas').getContext('2d');
  const font=(text,size)=>/[\u2e80-\u9fff]/u.test(text)?'600 '+size+'px '+cjk:'500 '+size+'px '+latin;
  function lines(text,width,size){
    const result=[];
    let value='',start=0;
    function flush(){
      const s=value.trimEnd(),face=font(s,size);
      measure.font=face;
      result.push({s,start,face,width:measure.measureText(s).width});
      value='';
    }
    function append(s,i){
      measure.font=font(value+s,size);
      if(value&&measure.measureText(value+s).width>width){
        // Keep closing punctuation with the preceding word and opening marks
        // with the next glyph, including when the text is Chinese or bilingual.
        const carry=/[“‘《【（「『]$/u.test(value)||/^[，。！？；：、”’》】）」』….,!?;:]/u.test(s);
        if(carry){
          const tail=value.match(/(?:[A-Za-z0-9À-ž’'-]+|.)$/u)[0];
          if(tail.length<value.length){
            value=value.slice(0,-tail.length);flush();value=tail;start=i-tail.length;
          }else if(measure.measureText(value+s).width<width+4){value+=s;return}
          else flush();
        }else flush();
        if(/^\s+$/u.test(s))return;
      }
      if(!value)start=i;
      value+=s;
    }
    for(const part of text.matchAll(/\r\n|[\r\n]|[A-Za-z0-9À-ž]+(?:[’'-][A-Za-z0-9À-ž]+)*|[^\r\n]/gu)){
      let i=part.index;
      const token=part[0];
      if(/^[\n\r]/.test(token)){flush();continue}
      measure.font=font(token,size);
      if(token.length>1&&measure.measureText(token).width>width){
        for(const char of token){append(char,i);i+=char.length}
      }else append(token,i);
    }
    if(value||!result.length)flush();
    return result;
  }
  function plate(label){
    const cv=document.createElement('canvas');
    cv.className='story-text';
    cv.setAttribute('role','img');cv.setAttribute('aria-label',label);
    return cv;
  }
  function paint(cv,text,{width,height=0,size,ink,accent,word,offset=0,left=false}){
    const inner=width-6,layout=lines(text,inner,size);
    let rows=layout;
    const floor=Math.min(size,Math.max(14,Math.round(width*.033)));
    while(height>0&&size>floor&&size*1.39*rows.length>height){
      size--;rows=lines(text,inner,size);
    }
    const step=Math.ceil(size*1.39),h=Math.max(1,rows.length*step+2);
    // Keep a scrollable line box for unusually long passages. The browser's
    // backing store remains bounded even on a high-density phone.
    const scale=Math.min(2.5,Math.max(1.5,root.devicePixelRatio||1),8192/h,4096/width);
    cv.width=Math.max(1,Math.ceil(width*scale));cv.height=Math.max(1,Math.ceil(h*scale));
    cv.style.width=width+'px';cv.style.height=h+'px';
    const g=cv.getContext('2d');g.scale(scale,scale);g.textBaseline='middle';
    let top=1;
    for(const row of rows){
      const x=left?3:(width-row.width)/2,y=top+step*.54;
      row.x=x;row.y=top;row.height=step;row.start+=offset;
      g.font=row.face;g.fillStyle=ink;g.fillText(row.s,x,y);
      if(word&&word.start<row.start+row.s.length&&word.end>row.start){
        const a=Math.max(0,word.start-row.start),b=Math.min(row.s.length,word.end-row.start);
        const prefix=g.measureText(row.s.slice(0,a)).width,end=g.measureText(row.s.slice(0,b)).width;
        g.save();g.beginPath();g.rect(x+prefix,top,end-prefix,step);g.clip();
        g.fillStyle=accent;g.fillText(row.s,x,y);g.restore();
      }
      top+=step;
    }
    return rows;
  }
  function paper(box,page,mode,geometry,seek){
    const cv=plate(mode==='spoken'?'':page.text);
    let text=page.text,word=null,offset=0,marks=[],areas=[],stamp='',rendered=false;
    if(mode!=='off')box.append(cv);
    function draw(){
      if(mode==='off'||mode==='spoken'&&!word)return;
      const geo=geometry();
      if(!geo)return;
      const side=['left','right'].includes(page.textLayout?.placement);
      const overlay=mode==='spoken'||geo.overlay||side||page.textLayout?.placement==='top';
      const width=Math.max(40,Math.floor(geo.width*(side ? .41 : .9)));
      const height=overlay?geo.art*(side ? .65 : .32):geo.height-geo.art-geo.folio;
      const size=Math.min(35,Math.max(16,Math.round(geo.width*(side ? .043 : .052))));
      const key=[width,height,geo.dark,offset,word?.start,word?.end,text].join('|');
      if(key===stamp)return;
      stamp=key;rendered=true;
      const rows=paint(cv,text,{width,height,size,offset,word,
        ink:overlay||geo.dark?'#fff7e8':'#233851',
        accent:overlay||geo.dark?'#ffcf60':'#aa481c'});
      box.classList.toggle('scroll-text',parseFloat(cv.style.height)>height+1);
      areas=[];
      if(!marks.length)return;
      let at=0;
      for(const row of rows){
        measure.font=row.face;
        while(at<marks.length&&marks[at].end<=row.start)at++;
        for(let i=at;i<marks.length&&marks[i].start<row.start+row.s.length;i++){
          const w=marks[i];
          const x=row.x+measure.measureText(row.s.slice(0,Math.max(0,w.start-row.start))).width;
          const right=row.x+measure.measureText(row.s.slice(0,w.end-row.start)).width;
          areas.push({x,right,y:row.y,h:row.height,word:w});
        }
      }
      if(word&&box.scrollHeight>box.clientHeight){
        const active=areas.find(a=>a.word===word);
        if(active&&(active.y<box.scrollTop||active.y+active.h>box.scrollTop+box.clientHeight))
          box.scrollTop=Math.max(0,active.y-box.clientHeight/3);
      }
    }
    cv.addEventListener('click',e=>{
      if(!areas.length)return;
      const rect=cv.getBoundingClientRect();
      const x=e.clientX-rect.left,y=e.clientY-rect.top;
      const hit=areas.find(a=>y>=a.y&&y<a.y+a.h&&x>=a.x-3&&x<=a.right+3);
      if(hit){e.stopPropagation();seek(hit.word.ms)}
    });
    function update(track){
      if(mode==='off'||!track.words.length||mode==='spoken'&&track.silent)return ()=>{};
      marks=track.words;
      cv.classList.add('phrase');stamp='';
      let last=-2,start=0;
      const first=marks.map((w,i)=>{
        const prev=marks[i-1];
        if(!prev||w.ms-prev.stop>155||/[，。！？、；：…\n]/u.test(track.text.slice(prev.end,w.start))||
           w.end-marks[start].start>24)start=i;
        return start;
      });
      return t=>{
        let lo=0,hi=marks.length;
        while(lo<hi){
          const mid=(lo+hi)>>1;
          if(marks[mid].ms<=t)lo=mid+1;else hi=mid;
        }
        const n=lo&&t<marks[lo-1].stop?lo-1:-1;
        if(last===n)return;
        last=n;word=n<0?null:marks[n];
        cv.classList.toggle('live-word',!!word);
        if(word)cv.dataset.word=track.text.slice(word.start,word.end);
        else delete cv.dataset.word;
        if(mode==='spoken'){
          box.classList.toggle('speaking',!!word);
          if(!word){cv.removeAttribute('aria-label');cv.width=1;stamp='';return}
          // Keep the original spaces between spoken English words.
          offset=marks[first[n]].start;text=track.text.slice(offset,word.end);
          cv.setAttribute('aria-label',text);
        }
        if(rendered||word)draw();
      };
    }
    function release(){
      if(!rendered)return;
      cv.width=cv.height=1;rendered=false;stamp='';areas=[];
    }
    return {draw,update,release};
  }
  function transcript(text,width,dark){
    const cv=plate(text);
    paint(cv,text,{width:Math.max(60,width),size:width<380?17:20,left:true,
      ink:dark?'#fff7e8':'#233851'});
    return cv;
  }
  function guard(host,signal){
    const doc=host.ownerDocument;
    const editing=node=>node?.closest?.('input,textarea,select,[contenteditable="true"]');
    const inside=e=>host.contains(e.target)||e.target===doc||e.target===doc.body||e.target===doc.documentElement;
    const clear=()=>{
      const s=doc.getSelection();
      if(s&&!s.isCollapsed&&(host.contains(s.anchorNode)||host.contains(s.focusNode)))s.removeAllRanges();
    };
    for(const name of ['selectstart','copy','cut','dragstart','contextmenu']){
      doc.addEventListener(name,e=>{
        if(!inside(e)||editing(e.target))return;
        e.preventDefault();clear();
      },{capture:true,signal});
    }
    doc.addEventListener('selectionchange',()=>{
      if(!editing(doc.activeElement))clear();
    },{signal});
    doc.addEventListener('keydown',e=>{
      if(inside(e)&&!editing(e.target)&&(e.ctrlKey||e.metaKey)&&
        ['c','a','x','insert'].includes(e.key.toLowerCase())){
        e.preventDefault();clear();
      }
    },{capture:true,signal});
  }
  root.CourseForgeText={paper,transcript,guard};
})(window);

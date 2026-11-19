import { useEffect, useRef, useState } from 'react';
import { cellKey, cellsInShape, clampRect, containsCell, groupPositions, sceneBounds, shapeBounds, shapeFromDrag, snapToGrid, tokenVisual, tokensInArea, type AreaEffect, type GridShape, type Snapshot, type Token } from '@caroba/shared';
import { clampCamera, fitCamera } from './sceneCamera';
import { assetUrl } from './serverAddress';
import { strokeCells } from './gridStroke';
import './grid.css';

export type Tool = 'pan'|'select'|'area'|'fog'|'erase'|'terrain'|'wall'|'text'|'eraseWall'|'map';
interface Props { snap: Snapshot; selected: string|null; selectedIds?:string[]; onSelect:(id:string|null)=>void; onSelectMany?:(ids:string[])=>void; onTokenTap?:(id:string,point:{x:number;y:number})=>void; onViewportCenter?:(point:{x:number;y:number})=>void; send:(action:any)=>void; tool:Tool; color:string; fog:'visible'|'partial'|'hidden'; areaEffect?:AreaEffect; areaShape?:GridShape['shape']; eraseLayer?:'terrain'|'fog'; onText:(x:number,y:number)=>void; onMapMove:(dx:number,dy:number)=>void; ping:{x:number;y:number;at:number}|null; active:boolean; readOnly?:boolean; showHealth?:boolean; showGridLines?:boolean; loadMapImage?:(source:string)=>Promise<Blob>; loadTokenImage?:(source:string)=>Promise<Blob> }
const BASE=64;
const effectColors:Record<AreaEffect,string>={fire:'rgba(217,87,45,.48)',water:'rgba(62,130,177,.48)',mist:'rgba(185,194,198,.38)',difficult:'rgba(132,115,74,.48)'};
function drawShape(ctx:CanvasRenderingContext2D,shape:GridShape){ctx.beginPath();if(shape.shape==='circle')ctx.arc(shape.x,shape.y,shape.radius,0,Math.PI*2);else ctx.rect(shape.x,shape.y,shape.width,shape.height);}
export function Grid({snap,selected,selectedIds=[],onSelect,onSelectMany,onTokenTap,onViewportCenter,send,tool,color,fog,areaEffect='fire',areaShape='circle',eraseLayer='terrain',onText,onMapMove,ping,active,readOnly=false,showHealth=true,showGridLines=true,loadMapImage,loadTokenImage}:Props) {
  const canvas=useRef<HTMLCanvasElement>(null), view=useRef({x:0,y:0,z:1}), pointers=useRef(new Map<number,{x:number;y:number}>());
  const sceneViews=useRef(new Map<string,{x:number;y:number;z:number}>()),sceneTouched=useRef(new Map<string,boolean>()),previousScene=useRef(snap.scene?.id??snap.room.id),viewInitialized=useRef(false),viewTouched=useRef(false);
  const drag=useRef<{token:Token;group:Token[];startX:number;startY:number;offsetX:number;offsetY:number;toX:number;toY:number;dx:number;dy:number;moved:boolean}|null>(null);
  const areaDrag=useRef<{start:{x:number;y:number};end:{x:number;y:number};kind:GridShape['shape'];moved:boolean}|null>(null);
  const hold=useRef<number|undefined>(undefined), pinching=useRef<{x:number;y:number;distance:number;z:number;vx:number;vy:number}|null>(null);
  const painted=useRef(new Map<string,{x:number;y:number}>()),mapMove=useRef({x:0,y:0});
  const cameraGesture=useRef(false), overview=useRef(false);
  const paintQueue=useRef<Array<{cells:Array<{x:number;y:number}>;color:string}>>([]),paintTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [mapStatus,setMapStatus]=useState<'idle'|'loading'|'error'>('idle');
  const [mapAttempt,setMapAttempt]=useState(0);
  const raf=useRef(0), image=useRef<HTMLImageElement|null>(null), latest=useRef({snap,selected,selectedIds,ping}),activeRef=useRef(active); latest.current={snap,selected,selectedIds,ping};activeRef.current=active;
  const dirty=()=>{ if(activeRef.current&&document.visibilityState!=='hidden'&&!raf.current) raf.current=requestAnimationFrame(draw); };
  const bounds=()=>sceneBounds(latest.current.snap.scene,latest.current.snap.map);
  function limitView(){const rect=canvas.current?.getBoundingClientRect();if(rect)view.current=clampCamera(view.current,bounds(),rect.width,rect.height,!overview.current&&latest.current.snap.scene.size==='image');}
  function recoverCamera(){
    const rect=canvas.current?.getBoundingClientRect();if(!rect?.width||!rect.height)return;
    const s=latest.current.snap;
    if(s.me.role==='player'){
      const token=s.tokens.find(t=>t.ownerId===s.me.playerId&&t.id===selected)??s.tokens.find(t=>t.ownerId===s.me.playerId);
      if(!token)return;
      view.current={z:1,x:rect.width/2-(token.x+token.size/2)*BASE,y:rect.height/2-(token.y+token.size/2)*BASE};
    }else{
      let b=bounds();
      if(!b){
        const boxes=s.tokens.map(t=>({x:t.x,y:t.y,width:t.size,height:t.size}));
        if(s.map.pixelWidth&&s.map.pixelHeight)boxes.push({x:s.map.imageX,y:s.map.imageY,width:s.map.pixelWidth/BASE*s.map.imageScale,height:s.map.pixelHeight/BASE*s.map.imageScale});
        for(const cell of [...s.terrain,...s.walls,...s.texts,...s.fog])boxes.push({x:cell.x,y:cell.y,width:1,height:1});
        for(const effect of s.effects??[]){const area=shapeBounds(effect);boxes.push({x:area.left,y:area.top,width:area.right-area.left,height:area.bottom-area.top});}
        let left=0,top=0,right=10,bottom=10;
        if(boxes.length){left=Infinity;top=Infinity;right=-Infinity;bottom=-Infinity;for(const box of boxes){left=Math.min(left,box.x);top=Math.min(top,box.y);right=Math.max(right,box.x+box.width);bottom=Math.max(bottom,box.y+box.height);}}
        b={left:left-1,top:top-1,right:right+1,bottom:bottom+1,width:right-left+2,height:bottom-top+2};
      }
      const z=Math.max(.001,Math.min(1,(rect.width-24)/(b.width*BASE),(rect.height-24)/(b.height*BASE)));
      view.current={z,x:rect.width/2-(b.left+b.right)/2*BASE*z,y:rect.height/2-(b.top+b.bottom)/2*BASE*z};
    }
    overview.current=true;viewTouched.current=true;viewInitialized.current=true;limitView();dirty();
  }
  function paintSegment(from:{x:number;y:number},to:{x:number;y:number}){
    for(const cell of strokeCells(from,to))if(containsCell(bounds(),cell.x,cell.y))painted.current.set(cellKey(cell.x,cell.y),cell);
  }
  function drainPaint(){
    const batch=paintQueue.current.shift();
    if(!batch){paintTimer.current=undefined;return;}
    send({type:'paintTerrain',...batch});
    // Leave room for movement and other actions within the server's rate limit.
    paintTimer.current=setTimeout(drainPaint,80);
  }
  useEffect(()=>{
    pointers.current.clear();cameraGesture.current=false;pinching.current=null;
    drag.current=null;areaDrag.current=null;painted.current.clear();mapMove.current={x:0,y:0};
    return()=>{clearTimeout(hold.current);clearTimeout(paintTimer.current);paintTimer.current=undefined;paintQueue.current=[];};
  },[snap.room.id,snap.scene.id]);
  function initialFocus(){const s=latest.current.snap,t=s.me.role==='player'?s.tokens.find(token=>token.ownerId===s.me.playerId):undefined;return t?{x:t.x+t.size/2,y:t.y+t.size/2}:undefined;}
  function refitView(){const rect=canvas.current?.getBoundingClientRect();if(rect?.width&&rect.height){view.current=fitCamera(bounds(),rect.width,rect.height,initialFocus());viewInitialized.current=true;}}
  function boundedPoint(point:{x:number;y:number}){const b=bounds();return b?{x:Math.max(b.left,Math.min(b.right,point.x)),y:Math.max(b.top,Math.min(b.bottom,point.y))}:point;}
  function boundedShape(shape:GridShape):GridShape{const b=bounds();if(!b)return shape;if(shape.shape==='rect'){const x=Math.max(b.left,Math.min(b.right,shape.x)),y=Math.max(b.top,Math.min(b.bottom,shape.y));return{shape:'rect',x,y,width:Math.min(shape.width,b.right-x),height:Math.min(shape.height,b.bottom-y)};}const radius=Math.min(shape.radius,shape.x-b.left,b.right-shape.x,shape.y-b.top,b.bottom-shape.y);return{...shape,radius:Math.max(0,radius)};}
  function world(px:number,py:number) { const v=view.current; return {x:(px-v.x)/(BASE*v.z),y:(py-v.y)/(BASE*v.z)}; }
  function draw() {
    raf.current=0; const el=canvas.current; if(!el) return;
    const {snap:s,selected:sel,selectedIds:many,ping:p}=latest.current;
    const ctx=el.getContext('2d'); if(!ctx) return;
    const rect=el.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
    if(!viewInitialized.current&&rect.width>0&&rect.height>0){view.current=fitCamera(sceneBounds(s.scene,s.map),rect.width,rect.height,initialFocus());viewInitialized.current=true;}
    limitView();onViewportCenter?.(world(rect.width/2,rect.height/2));
    if(el.width!==Math.round(rect.width*dpr)||el.height!==Math.round(rect.height*dpr)) {el.width=Math.round(rect.width*dpr);el.height=Math.round(rect.height*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.fillStyle='#0d161d'; ctx.fillRect(0,0,rect.width,rect.height);
    const v=view.current, unit=BASE*v.z, minX=Math.floor(-v.x/unit)-1,maxX=Math.ceil((rect.width-v.x)/unit)+1,minY=Math.floor(-v.y/unit)-1,maxY=Math.ceil((rect.height-v.y)/unit)+1;
    ctx.save();ctx.translate(v.x,v.y);ctx.scale(unit,unit);
    const sceneLimit=sceneBounds(s.scene,s.map);ctx.fillStyle=s.scene.backgroundColor??'#14212b';if(sceneLimit){ctx.fillRect(sceneLimit.left,sceneLimit.top,sceneLimit.width,sceneLimit.height);ctx.beginPath();ctx.rect(sceneLimit.left,sceneLimit.top,sceneLimit.width,sceneLimit.height);ctx.clip();}else{ctx.fillRect(minX,minY,maxX-minX+1,maxY-minY+1);}
    if(image.current?.complete&&image.current.naturalWidth) {
      const m=s.map;ctx.drawImage(image.current,m.imageX+mapMove.current.x,m.imageY+mapMove.current.y,image.current.naturalWidth/BASE*m.imageScale,image.current.naturalHeight/BASE*m.imageScale);
    }
    ctx.globalAlpha=.65;
    for(const cell of s.terrain)if(cell.x>=minX&&cell.x<=maxX&&cell.y>=minY&&cell.y<=maxY){ctx.fillStyle=cell.color;ctx.fillRect(cell.x,cell.y,1,1);}
    ctx.fillStyle=color;for(const cell of painted.current.values())ctx.fillRect(cell.x,cell.y,1,1);
    ctx.globalAlpha=1;
    for(const area of s.effects??[]){const bounds=shapeBounds(area);if(bounds.right<minX||bounds.left>maxX||bounds.bottom<minY||bounds.top>maxY)continue;ctx.fillStyle=effectColors[area.effect];if(!area.erasedCells?.length){drawShape(ctx,area);ctx.fill();continue;}const erased=new Set(area.erasedCells.map(cell=>cellKey(cell.x,cell.y)));ctx.save();drawShape(ctx,area);ctx.clip();for(const cell of cellsInShape(area))if(cell.x>=minX&&cell.x<=maxX&&cell.y>=minY&&cell.y<=maxY&&!erased.has(cellKey(cell.x,cell.y)))ctx.fillRect(cell.x,cell.y,1,1);ctx.restore();}
    if(showGridLines){
      const step=Math.pow(2,Math.max(0,Math.ceil(Math.log2(16/unit))));
      ctx.beginPath(); for(let x=Math.floor(minX/step)*step;x<=maxX+1;x+=step){ctx.moveTo(x,minY);ctx.lineTo(x,maxY+1);} for(let y=Math.floor(minY/step)*step;y<=maxY+1;y+=step){ctx.moveTo(minX,y);ctx.lineTo(maxX+1,y);}
      const rgb=parseInt((s.scene.backgroundColor??'#14212b').slice(1),16),light=((rgb>>16&255)*.2126+(rgb>>8&255)*.7152+(rgb&255)*.0722)>145;
      if(image.current?.complete&&image.current.naturalWidth){ctx.strokeStyle='rgba(8,18,24,.55)';ctx.lineWidth=2.5/unit;ctx.stroke();ctx.strokeStyle=s.room.mode==='combat'?'rgba(255,255,255,.60)':'rgba(255,255,255,.40)';}
      else ctx.strokeStyle=light?(s.room.mode==='combat'?'rgba(20,32,38,.34)':'rgba(20,32,38,.13)'):(s.room.mode==='combat'?'rgba(220,238,244,.30)':'rgba(220,238,244,.08)');
      ctx.lineWidth=1/unit;ctx.stroke();
    }
    for(const cell of s.fog)if(cell.x>=minX&&cell.x<=maxX&&cell.y>=minY&&cell.y<=maxY){ctx.fillStyle=cell.level==='hidden'?(s.me.role==='master'?'rgba(4,9,16,.55)':'rgba(4,9,16,.96)'):(s.me.role==='master'?'rgba(4,9,16,.22)':'rgba(4,9,16,.48)');ctx.fillRect(cell.x,cell.y,1,1);}
    ctx.strokeStyle='#f6c781';ctx.lineWidth=Math.max(3/unit,.055);ctx.lineCap='round';
    for(const w of s.walls) { if(w.x<minX-1||w.x>maxX+1||w.y<minY-1||w.y>maxY+1)continue; ctx.beginPath();if(w.side==='N'){ctx.moveTo(w.x,w.y);ctx.lineTo(w.x+1,w.y);}else{ctx.moveTo(w.x,w.y);ctx.lineTo(w.x,w.y+1);}ctx.stroke(); }
    const draft=areaDrag.current;
    if(draft){const shape=boundedShape(shapeFromDrag(draft.kind,draft.start,draft.end));ctx.save();ctx.fillStyle=tool==='select'?'rgba(232,244,250,.13)':tool==='fog'?'rgba(10,15,24,.55)':tool==='erase'?'rgba(240,240,240,.28)':effectColors[areaEffect];ctx.strokeStyle=tool==='select'?'#e4f3fb':'#f2f2f0';ctx.lineWidth=2/unit;ctx.setLineDash([8/unit,5/unit]);drawShape(ctx,shape);ctx.fill();ctx.stroke();ctx.restore();}
    ctx.textAlign='center';ctx.textBaseline='middle';
    const movingGroup=drag.current?.moved&&drag.current.group.length>1?new Map(groupPositions(drag.current.group,drag.current.dx,drag.current.dy,s.room.mode).map(position=>[position.tokenId,position])):null;
    for(const t of s.tokens) {
      if(t.x+t.size<minX||t.x>maxX||t.y+t.size<minY||t.y>maxY)continue;
      const moving=drag.current?.token.id===t.id?drag.current:null;
      const groupPosition=movingGroup?.get(t.id),x=groupPosition?.x??(moving?moving.toX:t.x),y=groupPosition?.y??(moving?moving.toY:t.y),visual=tokenVisual(t);
      const cached=visual.image?tokenImages.get(visual.image):undefined,imageReady=!!(cached?.complete&&cached.naturalWidth);
      ctx.fillStyle=imageReady?'#14212b':visual.color;ctx.beginPath();ctx.arc(x+t.size/2,y+t.size/2,t.size*.39,0,Math.PI*2);ctx.fill();
      if(sel===t.id||many.includes(t.id)){ctx.strokeStyle='#fff';ctx.lineWidth=3/unit;ctx.stroke();}
      if(imageReady&&cached){const portrait=cached.naturalHeight/cached.naturalWidth>1.1,side=Math.min(cached.naturalWidth,cached.naturalHeight)*(portrait?.65:1),sourceX=(cached.naturalWidth-side)/2,sourceY=portrait?Math.min(cached.naturalHeight-side,cached.naturalHeight*.03):(cached.naturalHeight-side)/2;ctx.save();ctx.beginPath();ctx.arc(x+t.size/2,y+t.size/2,t.size*.37,0,Math.PI*2);ctx.clip();ctx.drawImage(cached,sourceX,sourceY,side,side,x+t.size*.13,y+t.size*.13,t.size*.74,t.size*.74);ctx.restore();}
      ctx.font=`${Math.max(.18,Math.min(.25,t.size*.24))}px system-ui`;ctx.fillStyle='#fff';ctx.strokeStyle='#08131b';ctx.lineWidth=.055;ctx.strokeText(t.name,x+t.size/2,y+t.size*.82);ctx.fillText(t.name,x+t.size/2,y+t.size*.82);
      if(showHealth){ctx.fillStyle='#27333b';ctx.fillRect(x+t.size*.16,y+t.size*.92,t.size*.68,.06);ctx.fillStyle='#e56466';ctx.fillRect(x+t.size*.16,y+t.size*.92,t.size*.68*Math.max(0,Math.min(1,t.hp/t.maxHp)),.06);}
      if(moving&&moving.moved&&s.room.mode==='combat'){const distance=Math.max(Math.abs(x-t.x),Math.abs(y-t.y));ctx.fillStyle='#fff';ctx.font='.25px system-ui';ctx.fillText(`${distance} quadrados`,x+t.size/2,y-.25);}
    }
    ctx.font='.24px system-ui';ctx.fillStyle='#fff';for(const t of s.texts) if(t.x>=minX&&t.x<=maxX&&t.y>=minY&&t.y<=maxY) ctx.fillText(t.text,t.x+.5,t.y+.5);
    if(p&&Date.now()-p.at<1200){const q=(Date.now()-p.at)/1200;ctx.beginPath();ctx.arc(p.x+.5,p.y+.5,.25+q*.9,0,Math.PI*2);ctx.strokeStyle=`rgba(255,220,91,${1-q})`;ctx.lineWidth=.07;ctx.stroke();if(activeRef.current&&document.visibilityState!=='hidden')raf.current=requestAnimationFrame(draw);}
    ctx.restore();
  }
  const tokenImages=useRef(new Map<string,HTMLImageElement>()).current;
  const tokenImageUrls=useRef(new Map<string,string>()).current;
  useEffect(()=>{const sceneId=snap.scene?.id??snap.room.id;if(previousScene.current===sceneId)return;sceneViews.current.set(previousScene.current,{...view.current});sceneTouched.current.set(previousScene.current,viewTouched.current);const saved=sceneViews.current.get(sceneId),rect=canvas.current?.getBoundingClientRect();viewTouched.current=sceneTouched.current.get(sceneId)??false;view.current=saved??fitCamera(sceneBounds(snap.scene,snap.map),rect?.width??0,rect?.height??0,initialFocus());viewInitialized.current=!!saved||!!rect?.width;previousScene.current=sceneId;drag.current=null;areaDrag.current=null;dirty();},[snap.scene?.id,snap.room.id]);
  useEffect(()=>{if(viewTouched.current)limitView();else refitView();dirty();},[snap.scene.size,snap.scene.customWidth,snap.scene.customHeight,snap.map.image,snap.map.imageX,snap.map.imageY,snap.map.imageScale,snap.map.pixelWidth,snap.map.pixelHeight]);
  useEffect(()=>{
    const src=snap.map.image;
    if(!src){image.current=null;setMapStatus('idle');dirty();return;}
    const im=new Image();let cancelled=false,objectUrl:string|null=null;
    setMapStatus('loading');image.current=im;
    const failed=()=>{if(!cancelled){image.current=null;setMapStatus('error');dirty();}};
    im.onload=()=>{if(!cancelled){setMapStatus('idle');dirty();}};
    im.onerror=failed;
    if(loadMapImage){
      void loadMapImage(src).then(blob=>{
        if(cancelled)return;
        objectUrl=URL.createObjectURL(blob);im.src=objectUrl;
      }).catch(failed);
    }else im.src=assetUrl(src);
    return()=>{cancelled=true;im.onload=null;im.onerror=null;im.src='';if(objectUrl)URL.revokeObjectURL(objectUrl);image.current=null;};
  },[snap.map.image,loadMapImage,mapAttempt]);
  useEffect(()=>{mapMove.current={x:0,y:0};dirty();},[snap.map.imageX,snap.map.imageY]);
  useEffect(()=>{const activeSources=new Set(snap.tokens.map(token=>tokenVisual(token).image).filter((source):source is string=>!!source));for(const [source,cached] of tokenImages)if(!activeSources.has(source)){cached.onload=null;cached.src='';tokenImages.delete(source);const url=tokenImageUrls.get(source);if(url)URL.revokeObjectURL(url);tokenImageUrls.delete(source);}for(const source of activeSources)if(!tokenImages.has(source)){const im=new Image();im.onload=dirty;im.onerror=dirty;tokenImages.set(source,im);if(loadTokenImage){void loadTokenImage(source).then(blob=>{if(tokenImages.get(source)!==im)return;const url=URL.createObjectURL(blob);tokenImageUrls.set(source,url);im.src=url;}).catch(dirty);}else im.src=assetUrl(source);}dirty();},[snap,selected,selectedIds,ping,loadTokenImage]);
  useEffect(()=>{dirty();},[showGridLines]);
  useEffect(()=>()=>{for(const cached of tokenImages.values()){cached.onload=null;cached.src='';}tokenImages.clear();for(const url of tokenImageUrls.values())URL.revokeObjectURL(url);tokenImageUrls.clear();},[]);
  useEffect(()=>{const r=new ResizeObserver(()=>{if(viewTouched.current)limitView();else refitView();dirty();});if(canvas.current)r.observe(canvas.current);return()=>r.disconnect();},[]);
  useEffect(()=>{const node=canvas.current;if(!node)return;const wheel=(event:WheelEvent)=>{if(!activeRef.current)return;event.preventDefault();viewTouched.current=true;const rect=node.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top,v=view.current,w=world(x,y);v.z=Math.max(.001,Math.min(3.5,v.z*Math.exp(-event.deltaY*.001)));v.x=x-w.x*BASE*v.z;v.y=y-w.y*BASE*v.z;limitView();dirty();};node.addEventListener('wheel',wheel,{passive:false});return()=>node.removeEventListener('wheel',wheel);});
  useEffect(()=>{const visibility=()=>{if(document.visibilityState==='hidden'){clearTimeout(hold.current);hold.current=undefined;if(raf.current)cancelAnimationFrame(raf.current);raf.current=0;}else dirty();};document.addEventListener('visibilitychange',visibility);if(active)dirty();else{clearTimeout(hold.current);hold.current=undefined;if(raf.current)cancelAnimationFrame(raf.current);raf.current=0;}return()=>document.removeEventListener('visibilitychange',visibility);},[active]);
  useEffect(()=>{if(!active||snap.me.role!=='master')return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){onSelectMany?.([]);onSelect(null);dirty();}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[active,snap.me.role,onSelect,onSelectMany]);
  function local(e:React.PointerEvent<HTMLCanvasElement>){const r=e.currentTarget.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  function hit(x:number,y:number){return [...snap.tokens].reverse().find(t=>x>=t.x-.12&&x<t.x+t.size+.12&&y>=t.y-.12&&y<t.y+t.size+.12);}
  function pointerDown(e:React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);const p=local(e);pointers.current.set(e.pointerId,p);
    if(pointers.current.size>1){cameraGesture.current=true;clearTimeout(hold.current);drag.current=null;areaDrag.current=null;painted.current.clear();mapMove.current={x:0,y:0};const [a,b]=[...pointers.current.values()];const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};pinching.current={...mid,distance:Math.hypot(a.x-b.x,a.y-b.y),z:view.current.z,vx:view.current.x,vy:view.current.y};dirty();return;}
    if(cameraGesture.current)return;
    const w=world(p.x,p.y),canTouchToken=tool==='pan'||tool==='select'||readOnly,t=canTouchToken?hit(w.x,w.y):undefined;
    if(bounds()&&!containsCell(bounds(),Math.floor(w.x),Math.floor(w.y))&&!t)return;
    if(!readOnly&&t&&(snap.me.role==='master'||t.ownerId===snap.me.playerId)){const group=snap.me.role==='master'&&selectedIds.length>1&&selectedIds.includes(t.id)?snap.tokens.filter(token=>selectedIds.includes(token.id)):[t];drag.current={token:t,group,startX:p.x,startY:p.y,offsetX:w.x-t.x,offsetY:w.y-t.y,toX:t.x,toY:t.y,dx:0,dy:0,moved:false};onSelect(t.id);if(group.length===1)onSelectMany?.([t.id]);}
    else if(!readOnly&&t) onSelect(t.id);
    if(!readOnly&&snap.me.role==='master'&&!t&&['select','area','fog','erase'].includes(tool))areaDrag.current={start:boundedPoint(w),end:boundedPoint(w),kind:tool==='select'?'rect':areaShape,moved:false};
    if(!readOnly&&tool==='terrain'){painted.current.clear();paintSegment(w,w);dirty();}
    if(!readOnly&&(tool==='pan'||tool==='select'&&snap.me.role!=='master')&&!t)hold.current=window.setTimeout(()=>{const pos=world(p.x,p.y);if(containsCell(bounds(),Math.floor(pos.x),Math.floor(pos.y)))send({type:'ping',x:Math.floor(pos.x),y:Math.floor(pos.y)});hold.current=undefined;},500);
  }
  function pointerMove(e:React.PointerEvent<HTMLCanvasElement>) {
    if(!pointers.current.has(e.pointerId))return;const p=local(e),prev=pointers.current.get(e.pointerId)!;pointers.current.set(e.pointerId,p);
    if(pointers.current.size===2){const [a,b]=[...pointers.current.values()],start=pinching.current;if(!start)return;viewTouched.current=true;const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;const z=Math.max(.001,Math.min(3.5,start.z*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,start.distance)));view.current.z=z;view.current.x=mx-(start.x-start.vx)*z/start.z;view.current.y=my-(start.y-start.vy)*z/start.z;limitView();dirty();return;}
    if(cameraGesture.current)return;
    if(Math.hypot(p.x-prev.x,p.y-prev.y)>0&&Math.hypot(p.x-(drag.current?.startX??p.x),p.y-(drag.current?.startY??p.y))>5)clearTimeout(hold.current);
    if(drag.current){const d=drag.current;if(Math.hypot(p.x-d.startX,p.y-d.startY)>7){d.moved=true;const w=world(p.x,p.y),position={x:w.x-d.offsetX,y:w.y-d.offsetY};if(d.group.length>1){d.dx=position.x-d.token.x;d.dy=position.y-d.token.y;}else{const target=snap.room.mode==='combat'?snapToGrid(position):position,clamped=clampRect(bounds(),target.x,target.y,d.token.size,d.token.size);d.toX=clamped.x;d.toY=clamped.y;}}dirty();}
    else if(areaDrag.current){const draft=areaDrag.current;draft.end=boundedPoint(world(p.x,p.y));draft.moved=draft.moved||Math.hypot(draft.end.x-draft.start.x,draft.end.y-draft.start.y)*BASE*view.current.z>5;dirty();}
    else if(tool==='pan'||readOnly||tool==='select'&&snap.me.role!=='master'){if(p.x!==prev.x||p.y!==prev.y)viewTouched.current=true;view.current.x+=p.x-prev.x;view.current.y+=p.y-prev.y;limitView();clearTimeout(hold.current);dirty();}
    else if(tool==='map'){mapMove.current.x+=(p.x-prev.x)/(BASE*view.current.z);mapMove.current.y+=(p.y-prev.y)/(BASE*view.current.z);dirty();}
    else if(tool==='terrain'){paintSegment(world(prev.x,prev.y),world(p.x,p.y));dirty();}
  }
  function pointerUp(e:React.PointerEvent<HTMLCanvasElement>){
    if(!pointers.current.has(e.pointerId))return;
    const p=local(e),previous=pointers.current.get(e.pointerId)!;pointers.current.delete(e.pointerId);clearTimeout(hold.current);
    if(cameraGesture.current){
      pinching.current=null;drag.current=null;areaDrag.current=null;painted.current.clear();mapMove.current={x:0,y:0};
      if(pointers.current.size===0)cameraGesture.current=false;
      dirty();return;
    }
    if(e.type==='pointercancel'){drag.current=null;areaDrag.current=null;painted.current.clear();mapMove.current={x:0,y:0};dirty();return;}
    const d=drag.current;drag.current=null;
    if(d?.moved){if(d.group.length>1)send({type:'moveTokenGroup',members:d.group.map(token=>({tokenId:token.id,expectedVersion:token.version})),dx:d.dx,dy:d.dy});else send({type:'moveToken',tokenId:d.token.id,x:d.toX,y:d.toY,expectedVersion:d.token.version});dirty();return;}
    if(d){const rect=e.currentTarget.getBoundingClientRect(),v=view.current;onTokenTap?.(d.token.id,{x:rect.left+v.x+(d.token.x+d.token.size/2)*BASE*v.z,y:rect.top+v.y+(d.token.y+d.token.size)*BASE*v.z});}
    const draft=areaDrag.current;areaDrag.current=null;
    if(draft&&!readOnly){
      draft.end=boundedPoint(world(p.x,p.y));
      if(tool==='select'){const ids=draft.moved?tokensInArea(snap.tokens,shapeFromDrag('rect',draft.start,draft.end)):[];onSelectMany?.(ids);onSelect(ids.length===1?ids[0]:null);dirty();return;}
      let geometry=boundedShape(shapeFromDrag(draft.kind,draft.start,draft.end));
      if(geometry.shape==='circle'){if(geometry.radius<.5)return;geometry={...geometry,radius:Math.min(20,geometry.radius)};}else{if(geometry.width<.5||geometry.height<.5)return;geometry={...geometry,width:Math.min(40,geometry.width),height:Math.min(40,geometry.height)};}
      if(tool==='area')send({type:'addGridArea',effect:areaEffect,geometry});
      else if(tool==='fog')send({type:'applyArea',layer:'fog',operation:'paint',level:fog,geometry});
      else if(tool==='erase')send({type:'applyArea',layer:eraseLayer,operation:'erase',geometry});
      dirty();return;
    }
    if(readOnly)return;
    const w=world(p.x,p.y),x=Math.floor(w.x),y=Math.floor(w.y);
    if(tool==='map'){const delta=mapMove.current;if(delta.x||delta.y)onMapMove(delta.x,delta.y);return;}
    if(tool==='pan'||tool==='select'){if(!hit(w.x,w.y)){onSelect(null);if(snap.me.role==='master')onSelectMany?.([]);}return;}
    if(tool==='terrain'){
      paintSegment(world(previous.x,previous.y),w);
      const cells=[...painted.current.values()];painted.current.clear();
      for(let start=0;start<cells.length;start+=250)paintQueue.current.push({cells:cells.slice(start,start+250),color});
      if(paintTimer.current===undefined)drainPaint();
      dirty();
    }
    if(tool==='text')onText(x,y);
    if(tool==='wall'||tool==='eraseWall'){const fx=w.x-x,fy=w.y-y;const side=Math.min(fx,1-fx)<Math.min(fy,1-fy)?'W':'N';const ex=side==='W'&&fx>.5?x+1:x,ey=side==='N'&&fy>.5?y+1:y;send({type:'setWall',x:ex,y:ey,side,present:tool==='wall'});}
  }
  return <>
    <canvas ref={canvas} className="grid" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}/>
    {active&&!readOnly&&<button className="grid-camera" onClick={recoverCamera} disabled={snap.me.role==='player'&&!snap.tokens.some(t=>t.ownerId===snap.me.playerId)}>{snap.me.role==='player'?'Meu token':'Enquadrar cena'}</button>}
    {active&&mapStatus!=='idle'&&<div className="grid-map-status" role="status">
      {mapStatus==='loading'?'Carregando mapa…':<>Não foi possível carregar o mapa.<button onClick={()=>setMapAttempt(value=>value+1)}>Tentar novamente</button></>}
    </div>}
  </>;
}

// Development-only geometry generator. The app receives static SVG coordinates.
import { writeFileSync } from 'node:fs';

const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/Math.hypot(...a));
const average=points=>mul(points.reduce(add,[0,0,0]),1/points.length);
const tidy=v=>Math.round(v*1000)/1000;

function hullFaces(vertices){
  const found=new Map();
  for(let i=0;i<vertices.length-2;i++)for(let j=i+1;j<vertices.length-1;j++)for(let k=j+1;k<vertices.length;k++){
    const raw=cross(sub(vertices[j],vertices[i]),sub(vertices[k],vertices[i]));
    if(Math.hypot(...raw)<1e-7)continue;
    let normal=unit(raw),distance=dot(normal,vertices[i]);
    const deltas=vertices.map(p=>dot(normal,p)-distance);
    if(deltas.some(v=>v>1e-6)&&deltas.some(v=>v<-1e-6))continue;
    if(distance<0){normal=mul(normal,-1);distance=-distance;}
    const indices=vertices.map((p,index)=>Math.abs(dot(normal,p)-distance)<1e-6?index:-1).filter(i=>i>=0);
    const key=indices.join(',');if(found.has(key))continue;
    const center=average(indices.map(i=>vertices[i]));
    const u=unit(sub(vertices[indices[0]],center)),v=cross(normal,u);
    indices.sort((a,b)=>Math.atan2(dot(sub(vertices[a],center),v),dot(sub(vertices[a],center),u))-Math.atan2(dot(sub(vertices[b],center),v),dot(sub(vertices[b],center),u)));
    found.set(key,{indices,normal,distance});
  }
  return [...found.values()];
}
function rotate(p,[rx,ry,rz]){
  let [x,y,z]=p;
  [y,z]=[y*Math.cos(rx)-z*Math.sin(rx),y*Math.sin(rx)+z*Math.cos(rx)];
  [x,z]=[x*Math.cos(ry)+z*Math.sin(ry),-x*Math.sin(ry)+z*Math.cos(ry)];
  return [x*Math.cos(rz)-y*Math.sin(rz),x*Math.sin(rz)+y*Math.cos(rz),z];
}
function faceForward(vertices,face){
  const n=face.normal,target=[0,0,1],axis=cross(n,target),s=Math.hypot(...axis),c=dot(n,target);
  let result=vertices.map(p=>s<1e-7?(c>0?p:rotate(p,[Math.PI,0,0])):add(add(mul(p,c),cross(axis,p)),mul(axis,dot(axis,p)*(1-c)/(s*s))));
  const center=average(face.indices.map(i=>result[i])),tip=sub(result[face.indices[0]],center);
  const roll=Math.PI/2-Math.atan2(tip[1],tip[0]);
  return result.map(p=>rotate(p,[0,0,roll]));
}
function hull2(points){
  const sorted=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const lower=[],upper=[];
  for(const p of sorted){while(lower.length>1&&turn(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}
  for(const p of [...sorted].reverse()){while(upper.length>1&&turn(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}
  return [...lower.slice(0,-1),...upper.slice(0,-1)];
}
function roundedPath(points,radius=.018){
  const before=points.map((p,i)=>p.map((v,j)=>v+(points[(i+points.length-1)%points.length][j]-v)*radius));
  const after=points.map((p,i)=>p.map((v,j)=>v+(points[(i+1)%points.length][j]-v)*radius));
  return `M${after[0].map(tidy).join(' ')} `+points.map((p,index)=>{const i=(index+1)%points.length;return `L${before[i].map(tidy).join(' ')} Q${points[i].map(tidy).join(' ')} ${after[i].map(tidy).join(' ')}`;}).join(' ')+' Z';
}
const phi=(1+Math.sqrt(5))/2;
const cube=[];for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])cube.push([x,y,z]);
const tetra=[[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]];
const octa=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const icosa=[];for(const a of [-1,1])for(const b of [-phi,phi])icosa.push([0,a,b],[a,b,0],[b,0,a]);
const dodeca=[...cube];for(const a of [-1/phi,1/phi])for(const b of [-phi,phi])dodeca.push([0,a,b],[a,b,0],[b,0,a]);
const antiprism=[];for(let i=0;i<5;i++){
  const top=i*Math.PI*2/5,bottom=top+Math.PI/5;
  antiprism.push([Math.cos(top),.58,Math.sin(top)],[Math.cos(bottom),-.58,Math.sin(bottom)]);
}
const ten=hullFaces(antiprism).map(face=>mul(face.normal,1/face.distance));

function geometry(input,rotation,align=false,camera=5.5){
  const radius=Math.max(...input.map(p=>Math.hypot(...p)));
  let vertices=input.map(p=>mul(p,1/radius));
  const sourceFaces=hullFaces(vertices);
  if(align)vertices=faceForward(vertices,sourceFaces[0]);
  vertices=vertices.map(p=>rotate(p,rotation));
  const projection=p=>[p[0]*camera/(camera-p[2]),-p[1]*camera/(camera-p[2])];
  const projected=vertices.map(projection);
  const minX=Math.min(...projected.map(p=>p[0])),maxX=Math.max(...projected.map(p=>p[0])),minY=Math.min(...projected.map(p=>p[1])),maxY=Math.max(...projected.map(p=>p[1]));
  const scale=Math.min(106/(maxX-minX),106/(maxY-minY));
  const project=p=>{const [x,y]=projection(p);return [(x-(maxX+minX)/2)*scale+60,(y-(maxY+minY)/2)*scale+60];};
  const outline=roundedPath(hull2(vertices.map(project)),.028);
  const light=unit([-.65,.85,1.3]);
  const faces=sourceFaces.map(face=>{
    const points3=face.indices.map(i=>vertices[i]),center=average(points3);
    let normal=unit(cross(sub(points3[1],points3[0]),sub(points3[2],points3[0])));
    if(dot(normal,center)<0)normal=mul(normal,-1);
    if(dot(normal,sub([0,0,camera],center))<=1e-5)return null;
    const points=points3.map(project);
    const area=Math.abs(points.reduce((s,p,i)=>s+p[0]*points[(i+1)%points.length][1]-points[(i+1)%points.length][0]*p[1],0))/2;
    // Choose an upright local basis on the actual face plane.
    let u=unit(cross([0,1,0],normal));
    if(Math.hypot(...u)<1e-6)u=[1,0,0];
    const v=unit(cross(u,normal));
    const inradius=Math.min(...points3.map((p,i)=>Math.hypot(...cross(sub(points3[(i+1)%points3.length],p),sub(center,p)))/Math.hypot(...sub(points3[(i+1)%points3.length],p))));
    const textMatrix=(at=center,height=inradius*1.45)=>{
      const origin=project(at),pu=project(add(at,mul(u,height))),pv=project(add(at,mul(v,height)));
      return [pu[0]-origin[0],pu[1]-origin[1],pv[0]-origin[0],pv[1]-origin[1],...origin].map(tidy);
    };
    return {path:roundedPath(points),points:points.map(p=>p.map(tidy)),shade:tidy(.48+.62*Math.max(0,dot(normal,light))),normal:normal.map(tidy),area:tidy(area),depth:center[2],matrix:textMatrix()};
  }).filter(Boolean).sort((a,b)=>a.depth-b.depth);
  const main=faces.reduce((best,f,i)=>f.normal[2]>faces[best].normal[2]?i:best,0);
  return {outline,faces,main,totalFaces:sourceFaces.length};
}
// Fit a rotated ink rectangle inside the projected face. The extra space
// accounts for the numeral stroke, the facet edge and the fallback font.
function engraving(face,value,angle,preferredSize){
  const points=face.points;
  const edges=points.map(([x,y],i)=>{
    const [nextX,nextY]=points[(i+1)%points.length];
    return {x,y,nextX,nextY,cross:x*nextY-y*nextX};
  });
  const area2=edges.reduce((sum,edge)=>sum+edge.cross,0);
  const cx=edges.reduce((sum,e)=>sum+(e.x+e.nextX)*e.cross,0)/(3*area2);
  const cy=edges.reduce((sum,e)=>sum+(e.y+e.nextY)*e.cross,0)/(3*area2);
  const radians=angle*Math.PI/180;
  const cos=Math.cos(radians),sin=Math.sin(radians);
  const inward=edges.map(({x,y,nextX,nextY})=>{
    const dx=nextX-x,dy=nextY-y,sign=Math.sign(area2)/Math.hypot(dx,dy);
    return {x,y,nx:-dy*sign,ny:dx*sign};
  });

  for(let size=preferredSize;size>=8;size-=.5){
    const halfWidth=size*.315*value.length;
    const halfHeight=size*.39;
    const clearance=inward.map(({x,y,nx,ny})=>({
      x,y,nx,ny,
      inset:1.65+halfWidth*Math.abs(nx*cos+ny*sin)+halfHeight*Math.abs(ny*cos-nx*sin),
    }));
    let closest;
    for(let dy=-6;dy<=6;dy+=.5)for(let dx=-6;dx<=6;dx+=.5){
      const x=cx+dx,y=cy+dy,distance=dx*dx+dy*dy;
      if(closest && distance>=closest.distance)continue;
      if(clearance.every(e=>e.nx*(x-e.x)+e.ny*(y-e.y)>=e.inset)){
        closest={x,y,distance};
      }
    }
    if(closest)return {value,x:tidy(closest.x),y:tidy(closest.y),angle,size};
  }
  throw Error(`Engraving ${value} does not fit its projected face`);
}

const tetraApex=tetra.map(point=>{
  const tilted=rotate(point,[Math.PI/4,0,0]);
  const forward=rotate(tilted,[0,-Math.atan(1/Math.sqrt(2)),0]);
  return rotate(forward,[0,0,Math.PI/2]);
});
const uprightCube=cube.map(p=>rotate(p,[0,-.68,0]));
const models={
  0:geometry(cube,[.43,-.62,-.035]),
  4:geometry(tetraApex,[.075,-.045,.045],false,6),
  6:geometry(uprightCube,[.49,0,0],false,7),
  8:geometry(octa,[.16,-.16,0],false,6),
  10:geometry(ten,[-.44,-.28,-.02],true,7),
  12:geometry(dodeca,[.045,-.04,.025],true,7),
  20:geometry(icosa,[-.36,.2,Math.PI+.32],true,4.5),
  // The percentile uses its separate compact d10 pose.
  100:geometry(ten,[.20,-.36,.09],true),
};

// Assign values in the generated depth order. Angles follow the facets while
// keeping each engraving upright enough to read at the size of a die card.
const inscriptions={
  4:[['2',-12,20],['3',13,20],['4',-5,26]],
  6:[['6',0,27],['3',-11,25],['5',9,26]],
  8:[['2',-15,15],['4',-15,19],['6',15,19],['8',6,25]],
  10:[['3',-15,15],['5',15,16],['7',-15,19],['0',8,23]],
  12:[['9',13,16],['3',-18,17],['5',0,16],['6',16,17],['11',-15,16],['12',0,26]],
  20:[['2',-15,15],['6',14,11.5],['8',-13,16],['4',14,16],['10',-10,16],['14',-6,19],['20',0,24]],
};

for(const [sides,model] of Object.entries(models)){
  const total=sides==='100'?10:Number(sides)||6;
  if(model.totalFaces!==total)throw Error(`Invalid solid d${sides}: ${model.totalFaces} faces`);
  const labels=inscriptions[sides];
  if(labels && labels.length!==model.faces.length)throw Error(`Every visible d${sides} face needs an engraving`);
  for(const [index,face] of model.faces.entries()){
    if(labels)face.engraving=engraving(face,...labels[index]);
    delete face.depth;
  }
}

const types=`// Generated by scripts/generate-dice-geometry-3d.mjs. No 3D engine runs in the app.
export interface FaceEngraving {value:string;x:number;y:number;angle:number;size:number}
export interface ProjectedFace {path:string;points:number[][];shade:number;normal:number[];area:number;matrix:number[];engraving?:FaceEngraving}
export interface DiceGeometry {outline:string;faces:ProjectedFace[];main:number;totalFaces:number}
`;
const entries=Object.entries(models).map(([sides,model])=>
  `  ${sides}: {outline:${JSON.stringify(model.outline)},main:${model.main},totalFaces:${model.totalFaces},faces:[\n`+
  model.faces.map(face=>`    ${JSON.stringify(face)}`).join(',\n')+'\n  ]}',
);
writeFileSync('apps/dice/src/diceGeometry3D.ts',types+'export const diceGeometry:Record<number,DiceGeometry>={\n'+entries.join(',\n')+'\n};\n');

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

function geometry(input,rotation,align=false){
  const radius=Math.max(...input.map(p=>Math.hypot(...p)));
  let vertices=input.map(p=>mul(p,1/radius));
  const sourceFaces=hullFaces(vertices);
  if(align)vertices=faceForward(vertices,sourceFaces[0]);
  vertices=vertices.map(p=>rotate(p,rotation));
  const camera=5.5,projection=p=>[p[0]*camera/(camera-p[2]),-p[1]*camera/(camera-p[2])];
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
    return {path:roundedPath(points),points:points.map(p=>p.map(tidy)),shade:tidy(.48+.62*Math.max(0,dot(normal,light))),normal:normal.map(tidy),center:project(center).map(tidy),area:tidy(area),depth:center[2],matrix:textMatrix(),corners:points3.map(p=>textMatrix(add(center,mul(sub(p,center),.48)),inradius*1.03))};
  }).filter(Boolean).sort((a,b)=>a.depth-b.depth);
  const main=faces.reduce((best,f,i)=>f.normal[2]>faces[best].normal[2]?i:best,0);
  return {outline,faces,main,totalFaces:sourceFaces.length};
}
const models={
  0:geometry(cube,[.43,-.62,-.035]),
  4:geometry(tetra,[.28,-.58,-.035],true),
  6:geometry(cube,[.43,-.62,-.035]),
  8:geometry(octa,[.30,-.40,-.085]),
  10:geometry(ten,[.20,-.36,.09],true),
  12:geometry(dodeca,[.13,-.18,-.055],true),
  20:geometry(icosa,[.11,-.18,Math.PI-.065],true),
};
for(const [sides,model] of Object.entries(models)){
  if(model.totalFaces!==(Number(sides)||6))throw Error(`Invalid solid d${sides}: ${model.totalFaces} faces`);
  for(const face of model.faces)delete face.depth;
  console.log(`d${sides}: ${model.totalFaces} physical faces, ${model.faces.length} visible`);
}
const types=`// Generated by scripts/generate-dice-geometry-3d.mjs. No 3D engine runs in the app.
export interface ProjectedFace {path:string;points:number[][];shade:number;normal:number[];center:number[];area:number;matrix:number[];corners:number[][]}
export interface DiceGeometry {outline:string;faces:ProjectedFace[];main:number;totalFaces:number}
`;
writeFileSync('apps/dice/src/diceGeometry3D.ts',types+`export const diceGeometry:Record<number,DiceGeometry>=${JSON.stringify(models,null,2)};\n`);


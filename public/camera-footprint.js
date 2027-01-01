// First entry into a static ground footprint along the on-foot camera segment.
export function cameraFootprintFraction(x0,z0,x1,z1,colliders,pad=.25,y0,y1){
 // y0/y1 (optional) are the sight-line heights at the two ends. A collider whose true top (c.h)
 // sits below the line at the crossing point cannot be clipped by it: skip. Unlabeled colliders
 // (c.h == null) keep blocking at every height, the safe direction.
 const clears=(c,t)=>y0===undefined||c.h==null||c.h+.3>=y0+(y1-y0)*t;
 const dx=x1-x0,dz=z1-z0,l=dx*dx+dz*dz;let first=1;
 for(const c of colliders){
  if(c.off||c.wallEast)continue;
  if(c.hw!==undefined){
   let lo=0,hi=1;
   for(const[p,d,a,b]of[[x0,dx,c.x-c.hw-pad,c.x+c.hw+pad],[z0,dz,c.z-c.hd-pad,c.z+c.hd+pad]]){
    if(Math.abs(d)<1e-12){if(p<a||p>b){lo=2;break;}}
    else{let u=(a-p)/d,v=(b-p)/d;if(u>v)[u,v]=[v,u];lo=Math.max(lo,u);hi=Math.min(hi,v);}
   }if(lo<=hi&&clears(c,Math.max(0,lo)))first=Math.min(first,Math.max(0,lo));
  }else if(Number.isFinite(c.r)){
   const ox=x0-c.x,oz=z0-c.z,r=c.r+pad,q=ox*ox+oz*oz-r*r;
   if(q<=0){if(clears(c,0))first=0;continue;}if(!l)continue;
   const b=ox*dx+oz*dz,d=b*b-l*q;if(d<0)continue;
   const t=(-b-Math.sqrt(d))/l;if(t>=0&&t<=1&&clears(c,t))first=Math.min(first,t);
  }
 }return first;
}

/* IS THIS POINT INSIDE THE COLLIDER'S GROUND FOOTPRINT? The pull-in above answers one question: where does the camera
   line first ENTER a footprint. A footprint the look target is already standing in is not an entry - the player is in it -
   and pulling in for it drags the camera into the geometry instead of out of it. Measured on the live build: a player who
   walks to the X Layer Spire's base stands inside a 5.6u cylinder collider, the fraction came back 0 for it, and the camera
   ended 0.39u from the head with the spire's own wall filling the screen. The occluder ray below already refuses this case
   ("with the target inside the occluder it would drag the camera inside too"); this is the same rule for the ground test. */
export function footprintHolds(c,x,z){
 if(!c)return false;
 if(c.hw!==undefined)return Math.abs(x-c.x)<=c.hw&&Math.abs(z-c.z)<=c.hd;
 return Number.isFinite(c.r)&&(x-c.x)*(x-c.x)+(z-c.z)*(z-c.z)<=c.r*c.r;
}

const test = require("node:test");
const assert = require("node:assert/strict");
const { drawPhotos, drawNotes, createPage, coverHandoff } = require("../outputs/closing-renderer");

const image = (width, height) => ({ naturalWidth: width, naturalHeight: height });
const photo = (x, y, width, aspect, rotation, order) => ({
  x, y, width, aspect, rotation, order,
  reviewElement: { querySelector: () => image(aspect * 100, 100) },
});
const stamp = (x, y, width, rotation) => ({
  x, y, width, rotation, reviewElement: image(180, 120),
});

// Record transforms and clipping as a canvas does. The page clip must remain
// fixed in page coordinates while individual items rotate underneath it.
function recordingContext() {
  let matrix = [1, 0, 0, 1, 0, 0], clip = null, path = null;
  const stack = [], draws = [];
  function point(x, y) {
    const [a,b,c,d,e,f] = matrix;
    return [a*x+c*y+e, b*x+d*y+f];
  }
  function record(kind, x, y, w, h) {
    const corners = [point(x,y), point(x+w,y), point(x+w,y+h), point(x,y+h)];
    draws.push({ kind, clip: clip && [...clip], corners });
  }
  return {
    draws,
    save() { stack.push({ matrix: [...matrix], clip: clip && [...clip] }); },
    restore() { ({matrix,clip} = stack.pop()); },
    setTransform(...m) { matrix = m; },
    beginPath() { path = null; },
    rect(x,y,w,h) { path = [x,y,w,h]; },
    clip() { clip = path && [...path]; },
    translate(x,y) { const [a,b,c,d,e,f] = matrix; matrix = [a,b,c,d,e+a*x+c*y,f+b*x+d*y]; },
    rotate(t) {
      const [a,b,c,d,e,f] = matrix, s = Math.sin(t), k = Math.cos(t);
      matrix = [a*k+c*s,b*k+d*s,c*k-a*s,d*k-b*s,e,f];
    },
    fillRect(x,y,w,h) { record("fill",x,y,w,h); },
    strokeRect(x,y,w,h) { record("stroke",x,y,w,h); },
    drawImage(_img,x,y,w,h) { record("image",x,y,w,h); },
    measureText() { return { fontBoundingBoxAscent: 13 }; },
    fillText(text,x,y) { record("text",x,y-13,text.length*8,16); },
  };
}

for (const [name, width, height, mobile] of [
  ["mobile", 340, 478, true], ["desktop", 372, 524, false],
]) {
  test(name + " clips multiple rotated and resized photos and stamps to each page", () => {
    const photos = [
      photo(4, 8, 82, 1.8, 37, 3),
      photo(95, 92, 60, .65, -48, 1),
      photo(50, 50, 27, 1.2, 125, 2),
    ];
    const stamps = [stamp(1, 3, 170, 48), stamp(98, 96, 85, -32), stamp(50, 40, 45, 90)];
    const original = JSON.stringify({photos, stamps});
    const left = recordingContext(), right = recordingContext();
    drawPhotos(left, width, height, photos, mobile);
    drawNotes(right, width, height, {
      padding: width * (mobile ? .09 : .08), font: "16px cursive",
      fontSize: 16, color: "#171615", items: [{text:"A note", x:30, y:20}],
    }, stamps);
    assert.equal(left.draws.filter(d => d.kind === "image").length, 3);
    assert.equal(right.draws.filter(d => d.kind === "image").length, 3);
    assert(left.draws.every(d => d.clip.join() === [0,0,width,height].join()));
    assert(right.draws.filter(d => d.kind === "image").every(d => d.clip.join() === [0,0,width,height].join()));
    assert(right.draws.filter(d => d.kind === "text").every(d => {
      const [x,y,w,h] = d.clip;
      return x >= 0 && y >= 0 && x+w <= width && y+h <= height;
    }));
    // Some rotated corners extend past the paper; clipping must be active
    // before those transforms, including for edge-positioned stamps.
    for (const ctx of [left,right]) {
      assert(ctx.draws.some(d => d.corners.some(([x,y]) => x < 0 || y < 0 || x > width || y > height)));
    }
    assert.equal(JSON.stringify({photos, stamps}), original);
  });
  test(name + " bitmap retains logical proportions at high pixel density", () => {
    const ctx = recordingContext();
    const canvas = { getContext: () => ctx };
    const result = createPage(width, height, 2, c => drawPhotos(c, width, height, [], mobile), () => canvas);
    assert.equal(result.width, width * 2);
    assert.equal(result.height, height * 2);
  });
}

// Project the already-clipped page pixels through the same spine rotation and
// perspective used by the scene. Nothing painted can leave the projected leaf.
function clipPolygon(points, width, height) {
  const edges = [
    [0, 0, 1], [0, width, -1], [1, 0, 1], [1, height, -1],
  ];
  for (const [axis, boundary, sign] of edges) {
    const input = points;
    points = [];
    for (let i=0; i<input.length; i++) {
      const a=input[i], b=input[(i+1)%input.length];
      const insideA=(a[axis]-boundary)*sign >= -1e-8;
      const insideB=(b[axis]-boundary)*sign >= -1e-8;
      if (insideA) points.push(a);
      if (insideA !== insideB) {
        const t=(boundary-a[axis])/(b[axis]-a[axis]);
        points.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      }
    }
  }
  return points;
}
function insideQuad(point, quad) {
  const signs = quad.map((a,i) => {
    const b=quad[(i+1)%quad.length];
    return (b[0]-a[0])*(point[1]-a[1])-(b[1]-a[1])*(point[0]-a[0]);
  });
  return signs.every(s=>s>=-1e-6) || signs.every(s=>s<=1e-6);
}
for (const [name,w,h] of [["mobile",340,478],["desktop",372,524]]) {
  test(name + " clipped page textures stay inside projected leaves throughout the turn", () => {
    const left=recordingContext(), right=recordingContext();
    drawPhotos(left,w,h,[photo(2,3,82,1.8,45,1),photo(98,96,60,.65,-50,2)],name==="mobile");
    drawNotes(right,w,h,null,[stamp(1,2,170,45),stamp(99,98,90,-55)]);
    for (const angle of [0,30,60,89,91,120,150,179,180]) {
      const t=-angle*Math.PI/180;
      for (const [ctx,side] of [[left,"left"],[right,"right"]]) {
        function project([x,y]) {
          const u=x, z=side==="right" ? -u*Math.sin(t) : -1;
          const worldX=side==="right" ? w+u*Math.cos(t) : x;
          const factor=1800/(1800-z);
          return [w+(worldX-w)*factor, h/2+(y-h/2)*factor];
        }
        const quad=[[0,0],[w,0],[w,h],[0,h]].map(project);
        for (const draw of ctx.draws) {
          for (const p of clipPolygon(draw.corners,w,h)) {
            assert(insideQuad(project(p),quad), `${side} at ${angle} degrees`);
          }
        }
      }
    }
  });
}

for (const [name, bounds, size, center] of [
  ["mobile", {left:20,top:170,width:334,height:236}, {width:183.7,height:258.7}, [187,330]],
  ["desktop", {left:60,top:120,width:744,height:524}, {width:340,height:478.9}, [432,370]],
]) {
  test(name + " final turning cover aligns with the static rotated slot", () => {
    const angle=-.2*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    const targetWidth=size.width*c+size.height*Math.abs(s);
    const targetHeight=size.height*c+size.width*Math.abs(s);
    const target={left:center[0]-targetWidth/2,top:center[1]-targetHeight/2,
      width:targetWidth,height:targetHeight};
    const {dx,dy,scaleX,scaleY}=coverHandoff(bounds,target,size);
    const corner=[bounds.left+dx,bounds.top+dy];
    const transformedCenter=[
      corner[0]+size.width/2*c-size.height/2*s,
      corner[1]+size.width/2*s+size.height/2*c,
    ];
    assert(Math.abs(transformedCenter[0]-center[0])<1e-8);
    assert(Math.abs(transformedCenter[1]-center[1])<1e-8);
    assert(Math.abs(bounds.width/2*scaleX-size.width)<1e-8);
    assert(Math.abs(bounds.height*scaleY-size.height)<1e-8);
    // The flattened cover uses the slot centre and dimensions. Its four
    // corners must coincide with the final projected leaf, including rotation.
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const leafX=u*bounds.width/2*scaleX, leafY=v*bounds.height*scaleY;
      const leaf=[bounds.left+dx+leafX*c-leafY*s, bounds.top+dy+leafX*s+leafY*c];
      const x=(u-.5)*size.width, y=(v-.5)*size.height;
      const flat=[center[0]+x*c-y*s, center[1]+x*s+y*c];
      assert(Math.hypot(leaf[0]-flat[0],leaf[1]-flat[1])<1e-8);
    }
  });
}

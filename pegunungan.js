'use strict';

// The pavement begins at row 511 of the 724px panorama. Keep it and the cars
// together in the foreground, outside the moving camera's field of view.
(() => {
  const scene = document.querySelector('.scene');
  const photo = scene.querySelector('.landscape');
  let canvas = scene.querySelector('.terrain');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // On phones use independent, composited depth planes. Keep the road and
  // cars fixed to the page, and never allocate a WebGL or CPU canvas there.
  const compact = matchMedia('(max-width: 900px), (max-width: 1024px) and (max-height: 540px), (hover: none) and (pointer: coarse)');
  const nativeScroll = window.CSS && CSS.supports('animation-timeline: scroll(root block)') &&
    CSS.supports('animation-range: 0px 100px');
  const horizon = .34, edge = .7065;
  const clamp = x => Math.max(0, Math.min(1, x));
  const smooth = x => { x = clamp(x); return x*x*(3 - 2*x); };

  // A fixed relief mesh. Distances follow the two volcanic cones, the valley
  // between them, the forested ridges, and the palms at the side of the road.
  function distance(u, v) {
    const cone = (peak, summit, slope) => {
      const y = Math.max(0, v - summit);
      const dx = (u - peak) / (.095 + y * slope);
      return Math.exp(-dx*dx) * (1 + y*.78);
    };
    const main = cone(.321, .124, .54);
    const far = cone(.725, .198, .43);
    const ridge = .319 + .04*Math.cos(13*u) + .012*Math.cos(39*u);
    const trees = .46 - .04*Math.cos(7*u) - .014*Math.cos(27*u);
    let z = 1.47 - .43*main - .205*far;
    const folds = Math.sin(62*u + 3*v) * Math.sin(23*u - 6*v);
    z -= .017 * folds * smooth((v-.13)/.15);
    z += (.92 - .032*Math.sin(17*u) - z) * smooth((v-ridge+.093)/.31);
    z += (.753 - z) * smooth((v-trees+.03)/.265);
    const side = 1 - smooth((Math.min(u,1-u)-.051)/.147);
    return z + (.805 - z) * side;
  }

  function makeTerrain() {
    const cols = 112, rows = 36;
    const vertices = new Float32Array((cols+1)*(rows+1)*5);
    const faces = new Uint16Array(cols*rows*6);
    for (let j=0, i=0, n=0; j<=rows; j++) {
      for (let k=0; k<=cols; k++) {
        const u=k/cols, v=edge*j/rows, z=distance(u,v);
        // Recover world coordinates along each ray of the original camera.
        vertices[i++]=(u-.5)*3*z;
        vertices[i++]=(v-horizon)*z;
        vertices[i++]=z;
        vertices[i++]=u;
        vertices[i++]=v;
        if (k===cols || j===rows) continue;
        const a=j*(cols+1)+k, b=a+cols+1;
        faces[n++]=a; faces[n++]=b; faces[n++]=a+1;
        faces[n++]=b; faces[n++]=b+1; faces[n++]=a+1;
      }
    }
    return {vertices, faces};
  }

  // Perspective camera shared by both renderers. A shallow arc gives the
  // nearest foliage a longer path than the ridges behind the valley.
  function camera(t) {
    return [.018*t + .028*Math.sin(Math.PI*t), -.016*t, .252*t];
  }

  function gpu(gl, {vertices, faces}) {
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec2 uv;
      uniform vec3 eye;
      varying vec2 tex;
      void main() {
        vec3 p = position - eye;
        float y = p.y + ${horizon} * p.z;
        gl_Position = vec4(p.x * (2.0/3.0), p.z - 2.0*y/${edge}, p.z - 0.4, p.z);
        tex = uv;
      }`);
    attach(gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec2 tex;
      uniform sampler2D panorama;
      void main() {
        gl_FragColor = texture2D(panorama, tex);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    function attribute(name,size,offset) {
      const loc=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,20,offset);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    attribute('position',3,0);
    attribute('uv',2,12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,faces,gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const eye = gl.getUniformLocation(program,'eye');
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(1,1,1,1);
    return {
      limit: 2172,
      texture() {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,photo);
        if (gl.getError()!==gl.NO_ERROR) throw Error('Panorama unavailable');
      },
      draw([x,y,z]) {
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform3f(eye,x,y,z);
        gl.drawElements(gl.TRIANGLES,faces.length,gl.UNSIGNED_SHORT,0);
      }
    };
  }

  // Without WebGL, project the same geometry and scan-convert each triangle.
  // Reuse the pixel buffers and interpolate the texture in packed channels.
  function software(ctx, {vertices,faces}) {
    let source, pixels, frame, stride, h, w;
    const pos = new Float32Array(vertices.length);
    function triangle(a,b,c) {
      if (pos[a+1]>pos[b+1]) [a,b]=[b,a];
      if (pos[b+1]>pos[c+1]) [b,c]=[c,b];
      if (pos[a+1]>pos[b+1]) [a,b]=[b,a];
      const top=pos[a+1], mid=pos[b+1], bottom=pos[c+1];
      const end=Math.min(h,Math.ceil(bottom));
      const start=Math.max(0,Math.ceil(top));
      if (start>=end) return;
      const dy=1/(bottom-top);
      for (let row=start; row<end; row++) {
        const i=row<mid?a:b, j=row<mid?b:c;
        const s=(row-top)*dy, t=(row-pos[i+1])/(pos[j+1]-pos[i+1]);
        const x=pos[a]+(pos[c]-pos[a])*s;
        const x2=pos[i]+(pos[j]-pos[i])*t;
        const first=Math.max(0,Math.ceil(Math.min(x,x2)));
        const last=Math.min(w,Math.ceil(Math.max(x,x2)));
        if (first>=last) continue;
        let u=pos[a+3]+(pos[c+3]-pos[a+3])*s;
        let v=pos[a+4]+(pos[c+4]-pos[a+4])*s;
        const du=(pos[i+3]+(pos[j+3]-pos[i+3])*t-u)/(x2-x);
        const dv=(pos[i+4]+(pos[j+4]-pos[i+4])*t-v)/(x2-x);
        u+=du*(first-x); v+=dv*(first-x);
        for (let col=first, out=row*w+col; col<last; col++,out++,u+=du,v+=dv) {
          const ix=u|0, iy=v|0, p=iy*stride+ix;
          const xw=((u-ix)*256)|0, yw=((v-iy)*256)|0;
          const e=source[p], f=source[p+1], g=source[p+stride], l=source[p+stride+1];
          const rb=0xff00ff, green=0xff00;
          const hi=(((e&rb)*(256-xw)+(f&rb)*xw)>>>8)&rb;
          const lo=(((g&rb)*(256-xw)+(l&rb)*xw)>>>8)&rb;
          const hg=(e&green)*(256-xw)+(f&green)*xw;
          const lg=(g&green)*(256-xw)+(l&green)*xw;
          pixels[out]=0xff000000 | (((hi*(256-yw)+lo*yw)>>>8)&rb)
            | (((hg*(256-yw)+lg*yw)>>>16)&green);
        }
      }
    }
    return {
      limit: 1500,
      texture() {
        const buffer=document.createElement('canvas');
        stride=buffer.width=Math.min(2172,Math.max(1200,photo.width*2));
        buffer.height=Math.round(stride/3);
        const tmp=buffer.getContext('2d',{willReadFrequently:true});
        tmp.drawImage(photo,0,0,stride,buffer.height);
        source=new Uint32Array(tmp.getImageData(0,0,stride,buffer.height).data.buffer);
        for (let i=0;i<pos.length;i+=5) {
          pos[i+3]=vertices[i+3]*(stride-1.01);
          pos[i+4]=vertices[i+4]*(buffer.height-1);
        }
      },
      draw([x,y,z]) {
        if (w!==canvas.width || h!==canvas.height) {
          w=canvas.width; h=canvas.height;
          frame=ctx.createImageData(w,h);
          pixels=new Uint32Array(frame.data.buffer);
        }
        for (let i=0;i<pos.length;i+=5) {
          const invZ=1/(vertices[i+2]-z);
          pos[i]=((vertices[i]-x)*invZ/3+.5)*w-.5;
          pos[i+1]=((vertices[i+1]-y)*invZ+horizon)*h/edge-.5;
        }
        for (let i=0;i<faces.length;i+=3) {
          triangle(5*faces[i],5*faces[i+1],5*faces[i+2]);
        }
        ctx.putImageData(frame,0,0);
      }
    };
  }


  // A thin bank of morning mist for each valley, at separate depths. Build
  // the soft billows once, then let the camera pass them on the way in.
  function mist(left,top,size,z,wind) {
    const layer=document.createElement('canvas');
    layer.width=624;
    layer.height=100;
    layer.className='mist';
    const ctx=layer.getContext('2d');
    let seed=left*1000;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    for (let i=0;i<184;i++) {
      const u=random(), taper=Math.sin(Math.PI*u);
      const x=60+504*u, y=49+12*Math.sin(u*9)+32*(random()-.5)*taper;
      const radius=6+random()*25;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(2, .75);
      const cloud=ctx.createRadialGradient(0,0,0,0,0,radius);
      cloud.addColorStop(0,'rgba(255,255,255,'+(.13*taper)+')');
      cloud.addColorStop(1,'rgba(240,248,255,0)');
      ctx.fillStyle=cloud;
      ctx.fillRect(-radius,-radius,radius*2,radius*2);
      ctx.restore();
    }
    canvas.after(layer);
    return (t,[x,y,forward])=>{
      const scale=z/(z-forward);
      const u=.5+((left-.5)+(t*wind-x/3)/z)*scale;
      const v=horizon+(top-horizon-y/z)*scale;
      layer.style.transform='translate3d('+u*100+'%, '+v*100+'%,0) scale('+scale*size+') translate(-50%,-50%)';
      layer.style.opacity=.45*Math.min(1,t*4);
    };
  }

  let mobileView, peaks, fog;
  function phoneView() {
    if (!mobileView) {
      mobileView = document.createElement('div');
      mobileView.className = 'mountain-window';
      peaks = photo.cloneNode(false);
      peaks.className = 'mobile-peaks';
      fog = document.createElement('div');
      fog.className = 'mobile-fog';
      mobileView.append(peaks, fog);
      photo.after(mobileView);
      mobileView.classList.toggle('native-scroll', nativeScroll);
    }
    mobileView.hidden = false;
    if (nativeScroll) mobileView.style.setProperty('--travel', range + 'px');
  }

  // Safari versions without scroll timelines interpolate the same camera
  // path in a single animation frame, using only compositor transforms.
  function movePhone(t) {
    peaks.style.transform = 'perspective(1000px) translate3d('+(-.7*t)+'%,0,'+(155*t)+'px)';
    fog.style.transform = 'perspective(1000px) translate3d('+(7*t)+'%,0,'+(225*t)+'px)';
    fog.style.opacity = .32*t;
  }

  let renderer, field, clouds, range, end, frameId=0, lastTime=0, position=0;
  let sourceURL='', dirty=true, stopped=false, lastDrawn=-1;
  function measure() {
    const rect=scene.getBoundingClientRect();
    const top=rect.top+window.scrollY;
    const header=document.getElementById('header').offsetHeight;
    range=Math.max(160,Math.round(top-header+.20*rect.height));
    end=top-header+edge*rect.height;
    dirty=true;
    if (reduced.matches) {
      still();
      if (mobileView) mobileView.hidden=true;
      return;
    }
    if (compact.matches) {
      still();
      phoneView();
      if (nativeScroll) return;
    } else if (mobileView) {
      mobileView.hidden=true;
    }
    queue();
  }
  function useSoftware() {
    // Canvas context types cannot be changed once a context has been created.
    const other=canvas.cloneNode(false);
    canvas.replaceWith(other);
    canvas=other;
    renderer=software(canvas.getContext('2d',{alpha:false}),field);
    renderer.texture();
    sourceURL=photo.currentSrc;
    dirty=true;
  }
  function prepare() {
    if (!renderer) {
      field=field || makeTerrain();
      const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});
      if (gl) renderer=gpu(gl,field);
      if (!renderer) useSoftware();
    }
    if (sourceURL!==photo.currentSrc) {
      try {
        renderer.texture();
        sourceURL=photo.currentSrc;
      } catch {
        // Includes devices that limit textures to 2048 px.
        useSoftware();
      }
    }
    if (!clouds) clouds=[mist(.2,.369,.4,.84,.064),mist(.762,.324,.345,1.12,.051)];
    if (dirty) {
      const width=Math.round(Math.min(scene.clientWidth*Math.min(devicePixelRatio,2),renderer.limit));
      const height=Math.round(width*edge/3);
      if (canvas.width!==width) canvas.width=width;
      if (canvas.height!==height) canvas.height=height;
      dirty=false;
    }
  }
  function still() {
    canvas.hidden=true;
    if (clouds) clouds.forEach(move=>move(0,camera(0)));
  }
  function render(now) {
    frameId=0;
    if (reduced.matches || document.hidden || !photo.naturalWidth ||
        (compact.matches && nativeScroll)) return;
    if (window.scrollY>end) {
      // Resume from the near end of the path when scrolling back up.
      position=1;
      lastTime=0;
      return;
    }
    const goal=clamp(window.scrollY/range);
    const elapsed = now-lastTime;
    const dt=lastTime && elapsed<100 ? Math.min(42,elapsed) : 16;
    lastTime=now;
    position+=(goal-position)*(1-Math.exp(-dt/(compact.matches ? 48 : 65)));
    if (Math.abs(goal-position)<.001) position=goal;
    if (compact.matches) {
      movePhone(position);
      if (position!==goal) queue();
      return;
    }
    if (position===0) { still(); return; }
    if (!dirty && position===goal && position===lastDrawn && !canvas.hidden) return;
    const t=position*(1.45-.45*position);
    const eye=camera(t);
    try {
      prepare();
      renderer.draw(eye);
      canvas.hidden=false;
      clouds.forEach(move=>move(t,eye));
    } catch {
      // A static, complete scene remains available in restrictive browsers.
      still(); stopped=true; return;
    }
    lastDrawn=position;
    if (position!==goal) queue();
  }
  function queue() {
    if (!frameId && (!stopped || compact.matches)) frameId=requestAnimationFrame(render);
  }
  function restore() {
    renderer=null;
    sourceURL='';
    stopped=false;
    measure();
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    still();
    stopped=true;
  });
  canvas.addEventListener('webglcontextrestored',restore);
  photo.addEventListener('load',measure);
  document.addEventListener('visibilitychange',measure);
  [compact,reduced].forEach(query=>{
    if (query.addEventListener) query.addEventListener('change',measure);
    else query.addListener(measure);
  });
  // The mobile URL bar and keyboard resize the viewport during a gesture.
  // Only recompute the path when the actual hero geometry has changed.
  if ('ResizeObserver' in window) {
    const size = new ResizeObserver(measure);
    for (const el of [scene,document.querySelector('.intro'),document.getElementById('header')]) size.observe(el);
  } else {
    window.addEventListener('resize',measure);
  }
  window.addEventListener('pageshow',measure);
  window.addEventListener('scroll',()=>{
    if (reduced.matches || (compact.matches && nativeScroll)) return;
    if (window.scrollY<=end || position!==1) queue();
  },{passive:true});
  document.fonts.ready.then(measure);
  measure();

  // Prime the texture during idle time, without delaying the first paint.
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(()=>{
      if (stopped || renderer || compact.matches || reduced.matches || document.hidden ||
          !photo.naturalWidth || window.scrollY>end) return;
      try { prepare(); } catch { still(); }
    });
  }
})();

// CameraMaster 0.7.2 — dockable ScriptUI panel or floating palette.
(function (host) {
    var TAG = "CameraMaster/1/controller", SLOT = "CM Layer ", LOCAL = "CM Distance ";
    var DRAFT="CM Preview Distance",OFFSET="CM Preview Offset";
    var SHOT="CM Shot Distance ";
    var TARGET = "Target", DIST = "Distance", PREVIEW = "CM Preview (0 = off)";
    function fail(message) { throw new Error(message); }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function fx(layer) { return layer.property("ADBE Effect Parade"); }
    function prop(layer, name) { return fx(layer).property(name).property(1); }
    function tr(layer, name) { return layer.property("ADBE Transform Group").property("ADBE " + name); }
    function control(layer, name, type, value) {
        var e = fx(layer).addProperty("ADBE " + type + " Control");
        e.name = name;
        e.property(1).setValue(value);
    }
    function comp() {
        var c = app.project.activeItem;
        if (!(c instanceof CompItem)) fail("Open a composition first.");
        return c;
    }
    function checkEngine() {
        if (app.project.expressionEngine !== "javascript-1.0")
            fail("Choose JavaScript in Project Settings > Expressions.");
    }
    function rigLayer(l) { return l.nullLayer && l.comment.split("|")[0]===TAG; }
    function eligible(l) {
        return l && l.threeDLayer && l.hasVideo && !l.adjustmentLayer &&
            !(l instanceof CameraLayer) && !(l instanceof LightLayer) && !rigLayer(l);
    }
    function undo(label, fn) {
        app.beginUndoGroup("CameraMaster: " + label);
        try { fn(); } finally { app.endUndoGroup(); }
    }

    // Each interval is identified by its bounding key times, not its target names.
    // Store only numeric settings in the generated expressions. No external files,
    // project markers or extra Target keys are needed for playback.
    var motionPrefix="// CM timing 1 ";
    function defaults(){
        return [
            0,0,0,0,100,100,1,-1, // 0 timing and easing
            0,0,0,25,0,          // 8 path, direction, angle, magnitude, units
            0,0,180,0,           // 13 pivot slot (0 = destination), radius, sweep, reverse
            0,-100,0,0,100,0,    // 17 outgoing and incoming XYZ offsets
            0,3,0.15,            // 23 anticipation
            0,35,0.25,1,1,0,     // 26 legacy inertia and position/rotation/zoom switches
            0,5,2,4,1,1,0,       // 32 overshoot and channel switches
            0,25,15,50,0,        // 39 banking
            0,15,0,0             // 44 roll enabled, peak, mode, easing
        ];
    }
    function intervalID(a,b){return "t"+Math.round(a*1e6)+"_"+Math.round(b*1e6);}
    function readMotion(r){
        var data={global:defaults()},text=tr(r,"Position").expression || "";
        if(text.indexOf(motionPrefix)!==0)return data;
        var rows=text.split("\n")[0].substring(motionPrefix.length).split(";");
        for(var j=0;j<rows.length;j++){
            var parts=rows[j].split(":"),v=(parts[1]||"").split(",");
            if(/^f\d+_\d+$/.test(parts[0])){
                if(v.length!==4)continue;
            }else if(/^[ch]t-?\d+_-?\d+$/.test(parts[0])){
                if(parts[0].charAt(0)==="h" && v.length===5)v=v.concat([0,0]);
                if(v.length!==(parts[0].charAt(0)==="c"?9:7))continue;
            }else{
                if(!/^(global|t-?\d+_-?\d+)$/.test(parts[0]) || (v.length!==8 && v.length!==44 && v.length!==46 && v.length!==47 && v.length!==48 && v.length!==50))continue;
                // Keep the peak and mode, dropping legacy speed and easing.
                if(v.length===50)v=v.slice(0,46).concat([v[49]]);
                // 0.4.9 also used 48 entries, but slot 46 held speed (100–400).
                if(v.length===48 && Number(v[46])>=100)v=v.slice(0,46);
                if(v.length<48)v=v.concat(defaults().slice(v.length));
            }
            for(var i=0;i<v.length;i++){v[i]=Number(v[i]);if(!isFinite(v[i]))break;}
            if(i===v.length)data[parts[0]]=v;
        }
        return data;
    }
    function packMotion(data){
        var rows=[],table=[];
        for(var id in data)if(data.hasOwnProperty(id)){
            var values=data[id].join(",");
            rows.push(id+":"+values);
            table.push('"'+id+'":['+values+']');
        }
        return [motionPrefix+rows.join(";"),"var cmSettings={"+table.join(",")+"};"];
    }
    // Shared timing curve for the graph and the expression engine.
    var easeSource=[
        "function cmEase(u,m){",
        "var mode=m[3],out=m[4]/100,incoming=m[5]/100;",
        "if(mode===5)return u<=0?0:u>=1?1:u<0.5?Math.pow(2,20*u-10)/2:1-Math.pow(2,10-20*u)/2;",
        "if(mode===0 || mode===1)return u;",
        "if(mode===2)out=0;if(mode===3)incoming=0;",
        "if(mode===6){out=1.5*out-0.5;incoming=1.5*incoming-0.5;}",
        "return u+u*(1-u)*(incoming*u-out*(1-u));}"
    ].join("\n");
    // Compile only this constant formula, never text read from a project.
    var graphEase=new Function("u","m",easeSource+"\nreturn cmEase(u,m);");
    var rotationSource=[
        "// Unit quaternions [x,y,z,w]. AE Orientation composes Rx Ry Rz.",
        "function cmQuat(e){",
        "    var h=Math.PI/360,x=e[0]*h,y=e[1]*h,z=e[2]*h;",
        "    var a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),f=Math.cos(z),g=Math.sin(z);",
        "    return [b*c*f+a*d*g,a*d*f-b*c*g,a*c*g+b*d*f,a*c*f-b*d*g];",
        "}",
        "function cmProduct(p,q){",
        "    var x=p[0],y=p[1],z=p[2],w=p[3],a=q[0],b=q[1],c=q[2],d=q[3];",
        "    return [w*a+x*d+y*c-z*b,w*b-x*c+y*d+z*a,w*c+x*b-y*a+z*d,w*d-x*a-y*b-z*c];",
        "}",
        "function cmAngles(q){",
        "    var x=q[0],y=q[1],z=q[2],w=q[3],deg=180/Math.PI;",
        "    var sy=Math.max(-1,Math.min(1,2*(x*z+w*y)));",
        "    var ax,ay=Math.asin(sy),az;",
        "    if(Math.abs(sy)>1-1e-12){",
        "        ax=(sy<0?-1:1)*Math.atan2(2*(x*y+w*z),1-2*(x*x+z*z));az=0;",
        "    }else{",
        "        ax=Math.atan2(2*(w*x-y*z),1-2*(x*x+y*y));",
        "        az=Math.atan2(2*(w*z-x*y),1-2*(y*y+z*z));",
        "    }",
        "    return [ax*deg,ay*deg,az*deg];",
        "}",
        "// World-space relative rotation, with a deterministic tie at 180 degrees.",
        "function cmTurn(p,q){",
        "    var r=cmProduct(q,[-p[0],-p[1],-p[2],p[3]]);",
        "    var n=Math.sqrt(r[0]*r[0]+r[1]*r[1]+r[2]*r[2]);",
        "    if(n<1e-8)return null;",
        "    var sign=r[3]<-1e-10?-1:1;",
        "    return [sign*r[0]/n,sign*r[1]/n,sign*r[2]/n,Math.atan2(n,Math.abs(r[3]))];",
        "}",
        "function cmDirection(turn,index){",
        "    if(!index || !cmMode)return 1;",
        "    if(cmMode>=2){",
        "        var part=turn[cmAxis];",
        "        if(Math.abs(part)<1e-6)return 1;",
        "        return (cmMode===2?part:-part)<0?-1:1;",
        "    }",
        "    // Propagate the actual direction through the run, even during random seeks.",
        "    var sign=1,last=turn;",
        "    for(var j=index-1;j>=1;j--){",
        "        if(settings(j)[2]===1)break;",
        "        var a=sample(s.key(j).value,1),b=sample(s.key(j+1).value,1);",
        "        if(!a || !b)break;",
        "        var prev=cmTurn(cmQuat(a),cmQuat(b));",
        "        if(!prev)continue;",
        "        var alignment=last[0]*prev[0]+last[1]*prev[1]+last[2]*prev[2];",
        "        if(Math.abs(alignment)<1e-6)break;",
        "        if(alignment<0)sign=-sign;",
        "        last=prev;",
        "    }",
        "    return sign;",
        "}",
        "function cmRotate(a,b,t,index){",
        "    if(!a || !b)return a || b;",
        "    if(t===0)return a;",
        "    if(t===1)return b;",
        "    var startQ=cmQuat(a),turn=cmTurn(startQ,cmQuat(b));",
        "    if(!turn)return a;",
        "    var angle=(turn[3]-(cmDirection(turn,index)<0?Math.PI:0))*t;",
        "    var k=Math.sin(angle);",
        "    return cmAngles(cmProduct([k*turn[0],k*turn[1],k*turn[2],Math.cos(angle)],startQ));",
        "}"
    ].join("\n");
    var trajectorySource=[
        "// Evaluate camera positions, orientation and optional Zoom with the same clock.",
        "function limit(x){return Math.max(1,Math.min(count,x));}",
        "function unit(v){",
        "    var n=Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);",
        "    return n>1e-8?[v[0]/n,v[1]/n,v[2]/n]:null;",
        "}",
        "function slotDistance(x,at){",
        "    x=limit(x);var i=Math.floor(x);",
        "    var v=customSlots[i]?ctrl.effect('CM Distance '+i)(1).value:0;",
        "    if(customSlots[i]===2){",
        "        var shot=ctrl.effect('CM Shot Distance '+i)(1),t=at===undefined?time:at;",
        "        if(shot.numKeys){var key=shot.nearestKey(t);if(Math.abs(key.time-t)<0.000001)v=key.value;}",
        "    }",
        "    if(preview>count)v=ctrl.effect('CM Preview Distance')(1).value;",
        "    var dist=v>0?v:d;",
        "    return i===x?dist:dist+(slotDistance(i+1,at)-dist)*(x-i);",
        "}",
        "function framing(i,at){",
        "    var k=0,t=at===undefined?time:at;",
        "    if(customSlots[i]===2){",
        "        var shot=ctrl.effect('CM Shot Distance '+i)(1);",
        "        if(shot.numKeys){var key=shot.nearestKey(t);if(Math.abs(key.time-t)<0.000001)k=key.index;}",
        "    }",
        "    if(preview>count){var off=ctrl.effect('CM Preview Offset')(1).value;return [0,off[0],off[1],off[2]];}",
        "    return cmSettings['f'+i+'_'+k];",
        "}",
        "function aimPoint(L,i,at,t){",
        "    var p=L.toWorld(L.anchorPoint.valueAtTime(t),t),f=framing(i,at);",
        "    if(!f)return p;",
        "    var x=unit(L.toWorldVec([1,0,0],t)),y=unit(L.toWorldVec([0,1,0],t)),z=unit(L.toWorldVec([0,0,1],t));",
        "    if(x && y && z)for(var j=0;j<3;j++)p[j]+=x[j]*f[1]+y[j]*f[2]+z[j]*f[3];",
        "    return p;",
        "}",
        "function pose(i,kind,at){",
        "    var L;",
        "    try{L=ctrl.effect('CM Layer '+i)(1);}catch(err){return null;}",
        "    if(!L || L.index===ctrl.index || !L.anchorPoint || L.anchorPoint.value.length<3)return null;",
        "    // Freeze the direction reference at the shot endpoints so moving",
        "    // targets cannot flip the roll halfway through a transition.",
        "    if(kind===4)return unit(L.toWorldVec([1,0,0],at));",
        "    if(kind===5){",
        "        var normal=unit(L.toWorldVec([0,0,1],at));",
        "        if(!normal)return null;",
        "        var anchor=aimPoint(L,i,at,at),depth=slotDistance(i,at);",
        "        return [anchor[0]-depth*normal[0],anchor[1]-depth*normal[1],anchor[2]-depth*normal[2]];",
        "    }",
        "    var w=unit(L.toWorldVec([0,0,1]));",
        "    if(!w)return null;",
        "    if(kind===1){",
        "        var u=unit(L.toWorldVec([1,0,0])),v=unit(L.toWorldVec([0,1,0]));",
        "        if(!u || !v)return null;",
        "        var x,y=Math.asin(Math.max(-1,Math.min(1,w[0]))),z;",
        "        if(Math.abs(Math.cos(y))>0.00001){",
        "            x=Math.atan2(-w[1],w[2]);z=Math.atan2(-v[0],u[0]);",
        "        }else{x=(w[0]<0?-1:1)*Math.atan2(u[1],v[1]);z=0;}",
        "        return [x*180/Math.PI,y*180/Math.PI,z*180/Math.PI];",
        "    }",
        "    var p=aimPoint(L,i,at,time);",
        "    var dist=slotDistance(i,at);",
        "    return kind===3?p:[p[0]-dist*w[0],p[1]-dist*w[1],p[2]-dist*w[2]];",
        "}",
        "function delta(a,b,kind){",
        "    var v=b-a;",
        "    return kind===1?v-360*Math.floor((v+180)/360):v;",
        "}",
        "function blend(a,b,t,kind){",
        "    if(!a)return b;if(!b)return a;",
        "    if(kind===1)return cmRotate(a,b,t,0);",
        "    var r=[];",
        "    for(var j=0;j<3;j++)r[j]=a[j]+delta(a[j],b[j],kind)*t;",
        "    return r;",
        "}",
        "function sample(x,kind,at){",
        "    x=limit(x);var i=Math.floor(x);",
        "    return x===i?pose(i,kind,at):blend(pose(i,kind,at),pose(i+1,kind,at),x-i,kind);",
        "}",
        "function settings(i){",
        "    return cmSettings['t'+Math.round(s.key(i).time*1e6)+'_'+Math.round(s.key(i+1).time*1e6)]||cmSettings.global;",
        "}",
        "function resolve(){",
        "    if(preview>0)return sample(preview>count?preview-count:preview,channel);",
        "    if(s.numKeys<2)return sample(s.value,channel,s.numKeys?s.key(1).time:time);",
        "    var k=s.nearestKey(time),i=k.index-(k.time>time?1:0);",
        "    if(i<1 || i>=s.numKeys)return sample(s.value,channel,k.time);",
        "    var a=s.key(i).value,b=s.key(i+1).value,m=settings(i);",
        "    if(m[2]===1 || (a===b && !framing(a,s.key(i).time) && !framing(b,s.key(i+1).time) && !(channel===1 && m[44] && m[45]) && slotDistance(a,s.key(i).time)===slotDistance(b,s.key(i+1).time)))return sample(a,channel,s.key(i).time);",
        "    var start=s.key(i).time,end=s.key(i+1).time,span=end-start;",
        "    var room=Math.max(0,span-thisComp.frameDuration);",
        "    var before=Math.min(room,m[0]),after=Math.min(room-before,m[1]);",
        "    if(m[7]>=0)after=Math.min(room-before,Math.max(after,span-before-m[7]));",
        "    var duration=span-before-after,u=(time-start-before)/duration;",
        "    if(u<=0 || u>=1)return sample(u<=0?a:b,channel,u<=0?start:end);",
        "    var fly=m[2]===2,enter=i>1 && settings(i-1)[2]===2 && !before;",
        "    function progress(kind){",
        "        var f=u,offset=0;",
        "        if(m[23] && m[24] && m[25] && !enter){",
        "            var lead=Math.min(0.45,m[25]/duration);",
        "            if(f<lead)return -m[24]/100*Math.sin(Math.PI*f/lead);",
        "            f=(f-lead)/(1-lead);",
        "        }",
        "        if(kind<3 && m[26] && m[29+kind]){",
        "            var lag=m[27]/100*(1-Math.exp(-m[28]/duration*5));",
        "            f-=lag*f*(1-f);",
        "        }",
        "        if(kind<3 && m[32] && m[36+kind] && !fly && m[33]){",
        "            var tail=Math.min(0.45,1.25/(Math.max(0.1,m[34])*duration));",
        "            if(f>1-tail){",
        "                var t=(f-1+tail)/tail;",
        "                offset=m[33]/100*Math.sin(2*Math.PI*m[34]*duration*tail*t)*Math.exp(-m[35]*t)*(1-t*t);",
        "                f=1;",
        "            }else f/=1-tail;",
        "        }",
        "        var q=m[3]===1 && a!==b?(s.valueAtTime(start+span*f)-a)/(b-a):cmEase(f,m);",
        "        return q+offset;",
        "    }",
        "    var A=sample(a,0,start),B=sample(b,0,end);",
        "    if(!A || !B)return sample(A?a:b,channel);",
        "    var pivot=m[8]===3?sample(m[13]>0 && m[13]<=count?m[13]:b,3,end):null;",
        "    var prev=enter?sample(s.key(i-1).value,0,s.key(i-1).time):null;",
        "    var next=fly && i+1<s.numKeys?sample(s.key(i+2).value,0,s.key(i+2).time):null;",
        "    function path(t){",
        "        var p=blend(A,B,t,0),v=t*(1-t),j;",
        "        if(m[8]===1 || m[8]===2){",
        "            var dx=B[0]-A[0],dy=B[1]-A[1],dz=B[2]-A[2];",
        "            var magnitude=m[11]*(m[12]?1:Math.sqrt(dx*dx+dy*dy+dz*dz)/100);",
        "            var angle=(m[9]===4?m[10]:[0,180,270,90][m[9]])*Math.PI/180;",
        "            var h=magnitude*(m[8]===1?4*v:Math.sin(t*Math.PI*2));",
        "            p[0]+=Math.sin(angle)*h;p[1]-=Math.cos(angle)*h;",
        "        }else if(m[8]===3 && pivot){",
        "            var startAngle=Math.atan2(A[0]-pivot[0],pivot[2]-A[2]);",
        "            var turn=m[15]*Math.PI/180*(m[16]?-1:1);",
        "            var angle=startAngle+turn*t,radius=m[14]||Math.max(0.01,slotDistance(a,start)+(slotDistance(b,end)-slotDistance(a,start))*t);",
        "            // Blend into and out of the circular track without jumping at keys.",
        "            var edge=Math.max(0,Math.min(1,Math.min(t,1-t)*5));",
        "            var weight=edge*edge*(3-2*edge);",
        "            p[0]+=(pivot[0]+radius*Math.sin(angle)-p[0])*weight;",
        "            p[2]+=(pivot[2]-radius*Math.cos(angle)-p[2])*weight;",
        "        }else if(m[8]===4){",
        "            for(j=0;j<3;j++)p[j]=A[j]+(B[j]-A[j])*t*t*(3-2*t)+3*v*((1-t)*m[17+j]+t*m[20+j]);",
        "        }",
        "        return p;",
        "    }",
        "    // Blend a shared, time-weighted tangent into each side of a fly-through.",
        "    function tangent(left,mid,right){",
        "        var v=[right[0]-left[0],right[1]-left[1],right[2]-left[2]];",
        "        if(unit(v))return v;",
        "        // A return to the same shot needs a perpendicular tangent at the turn.",
        "        var x=mid[0]-left[0],y=mid[1]-left[1],z=mid[2]-left[2];",
        "        return Math.abs(x)+Math.abs(y)>0.0001?[-y,x,0]:[z,0,0];",
        "    }",
        "    function point(t){",
        "        var p=path(t),j,w,dt,v;",
        "        if(prev && u<0.5){",
        "            w=1-2*u;w=w*w*(3-2*w);dt=end-s.key(i-1).time;v=tangent(prev,A,B);",
        "            for(j=0;j<3;j++)p[j]+=(A[j]+v[j]*duration*u/dt-p[j])*w;",
        "        }",
        "        if(next && u>0.5){",
        "            w=2*u-1;w=w*w*(3-2*w);dt=s.key(i+2).time-start;v=tangent(A,B,next);",
        "            for(j=0;j<3;j++)p[j]+=(B[j]-v[j]*duration*(1-u)/dt-p[j])*w;",
        "        }",
        "        return p;",
        "    }",
        "    var pt=progress(0);",
        "    if(channel===0)return point(pt);",
        "    var rot=cmRotate(sample(a,1),sample(b,1),progress(1),i);",
        "    if(!rot)return value;",
        "    if(pivot){",
        "        var eye=point(pt),dx=pivot[0]-eye[0],dy=pivot[1]-eye[1],dz=pivot[2]-eye[2];",
        "        var aim=[-Math.atan2(dy,Math.sqrt(dx*dx+dz*dz))*180/Math.PI,Math.atan2(dx,dz)*180/Math.PI,rot[2]];",
        "        var z=Math.max(0,Math.min(1,Math.min(pt,1-pt)*5));",
        "        rot=blend(rot,aim,z*z*(3-2*z),1);",
        "    }",
        "    if(m[39]){",
        "        var step=0.02+0.16*m[42]/100;",
        "        var l=path(pt-step),r=path(pt+step),center=path(pt);",
        "        var vx=r[0]-l[0],vy=r[1]-l[1],vz=r[2]-l[2];",
        "        var turn=(vx*(r[1]+l[1]-2*center[1])-vy*(r[0]+l[0]-2*center[0])+vz*(r[0]+l[0]-2*center[0]));",
        "        var bank=Math.atan2(turn,step*(vx*vx+vy*vy+vz*vz)+1e-8)*180/Math.PI*m[40]/100;",
        "        rot[2]+=(m[43]?-1:1)*Math.max(-m[41],Math.min(m[41],bank))*Math.sin(Math.PI*u);",
        "    }",
        "    // One complete roll in the selected window. Leave the other half untouched.",
        "    var rollStart=m[46]===2?0.5:0,rollEnd=m[46]===1?0.5:1;",
        "    if(m[44] && u>rollStart && u<rollEnd && duration*(rollEnd-rollStart)+1e-8>=2*thisComp.frameDuration){",
        "        var phase=(u-rollStart)/(rollEnd-rollStart),back=phase>0.5;",
        "        var legTime=2*phase-(back?1:0);",
        "        var amount=legTime;",
        "        if(!m[47])amount=(1-Math.cos(Math.PI*legTime))/2;",
        "        if(m[47]===2)amount=legTime*legTime;",
        "        if(m[47]===3)amount=legTime*(2-legTime);",
        "        var right=sample(a,4,start),source=sample(a,5,start),dest=sample(b,5,end),side=0;",
        "        if(right && source && dest){",
        "            for(var axis=0;axis<3;axis++)side+=(dest[axis]-source[axis])*right[axis];",
        "        }",
        "        rot[2]+=(side < -0.001?-1:1)*m[45]*(back?1-amount:amount);",
        "    }",
        "    return rot;",
        "}",
        ""
    ].join("\n");
    var shakeSource=[
        "// Use absolute time and seeded samples so scrubbing and rendering agree.",
        "function shake(base){",
        "    if(preview>0 || !count)return base;",
        "    function shakeRow(prefix,j){",
        "        return j>=1 && j<s.numKeys?cmSettings[prefix+'t'+Math.round(s.key(j).time*1e6)+'_'+Math.round(s.key(j+1).time*1e6)]:null;",
        "    }",
        "    var near=s.numKeys?s.nearestKey(time):null,i=near?near.index-(near.time>time?1:0):0;",
        "    var camera=shakeRow('c',i),hit=null;",
        "    function read(name,index){",
        "        var row=index<9?camera:hit;",
        "        if(row)return row[index<9?index:index-9];",
        "        if(index>=14 && !hasTiming)return 0;",
        "        return ctrl.effect('CM '+name)(1).value;",
        "    }",
        "    var continuous=read('Camera Shake',0)>0;",
        "    var first=ctrl.inPoint,last=ctrl.outPoint;",
        "    var mode=Math.round(read('Shake Activity',6)),arrival=null,travel=false;",
        "    var from=first,to=last,hitKey=0;",
        "    if(time<first || time>=last)return base;",
        "    function interval(j){",
        "        var a=s.key(j),b=s.key(j+1),m=settings(j);",
        "        if(a.value===b.value && slotDistance(a.value,a.time)===slotDistance(b.value,b.time))return null;",
        "        if(m[2]===1)return [b.time,b.time];",
        "        var span=b.time-a.time,room=Math.max(0,span-thisComp.frameDuration);",
        "        var before=Math.min(room,m[0]),after=Math.min(room-before,m[1]);",
        "        if(m[7]>=0)after=Math.max(after,Math.min(room-before,span-before-m[7]));",
        "        return [a.time+before,b.time-after];",
        "    }",
        "    var frame=thisComp.frameDuration;",
        "    function impactTime(j,seg){",
        "        var end=seg[1],span=end-seg[0],m=settings(j);",
        "        var shift=Math.max(-30,Math.min(30,Math.round(read('Impact Timing',14))));",
        "        var early=0;",
        "        if(read('Automatic Timing',15)>0 && span>0 && m[2]===0 && m[3]!==0){",
        "            var a=s.key(j),b=s.key(j+1),A=sample(a.value,5,a.time),B=sample(b.value,5,b.time);",
        "            if(A && B){",
        "                var pixels=length(A,B),limit=Math.min(30,Math.floor(span/(4*frame)+1e-6));",
        "                for(var k=1;pixels>1 && k<=limit;k++){",
        "                    var fraction=1-k*frame/span;",
        "                    var progress=m[3]===1 && a.value!==b.value?(s.valueAtTime(a.time+(b.time-a.time)*fraction)-a.value)/(b.value-a.value):cmEase(fraction,m);",
        "                    if(Math.abs(1-progress)*pixels>1)break;",
        "                    early=k;",
        "                }",
        "            }",
        "        }",
        "        return end+(shift-early)*frame;",
        "    }",
        "    // Hold fades always use actual travel boundaries, never shifted hits.",
        "    if(s.numKeys>=2 && mode){",
        "        var now=i>=1 && i<s.numKeys?interval(i):null;",
        "        travel=!!(now && time>=now[0] && time<now[1]);",
        "        if(travel){from=now[0];to=now[1];}",
        "        if(!travel && mode===2){",
        "            for(var j=Math.min(i,s.numKeys-1);j>=1;j--){",
        "                var seg=interval(j);",
        "                if(seg && time>=seg[1]){from=Math.max(first,seg[1]);break;}",
        "            }",
,
        "            for(var h=Math.max(1,i);h<s.numKeys;h++){",
        "                var future=interval(h);",
        "                if(future && future[0]>time){to=Math.min(last,future[0]);break;}",
        "            }",
        "        }",
        "    }",
        "    if(camera){",
        "        from=Math.max(from,s.key(i).time);to=Math.min(to,s.key(i+1).time);",
        "    }",
        "    function ramp(elapsed,seconds){return seconds<=0?1:Math.max(0,Math.min(1,elapsed/seconds));}",
        "    function hash(n){var z=Math.sin(n*12.9898+78.233)*43758.5453;return 2*(z-Math.floor(z))-1;}",
        "    function wave(x,seed,smooth){",
        "        var n=Math.floor(x),t=x-n;",
        "        var a=hash(n+seed),b=hash(n+1+seed);",
        "        return a+(b-a)*t*(1+smooth*((3-2*t)*t-1));",
        "    }",
        "    var result=[base[0],base[1],base[2]],axis;",
        "    if(continuous && (!mode || (mode===1?travel:!travel))){",
        "        var gain=read('Shake Intensity',2)/100;",
        "        gain*=ramp(time-(mode || camera?from:first),read('Shake Fade In',7))*ramp((mode || camera?to:last)-time,read('Shake Fade Out',8));",
        "        var hz=read('Shake Speed',3),seed=read('Shake Seed',4),smooth=read('Shake Smooth',5)/100;",
        "        var scale=channel?[1.2,1.4,1.8]:[36,30,12];",
        "        for(axis=0;axis<3;axis++)",
        "            result[axis]+=gain*scale[axis]*wave(time*hz*2,seed*79+axis*127+channel*719,smooth);",
        "    }",
        "    // Look ahead for early hits and behind for delayed bursts across keys.",
        "    if(s.numKeys>=2 && (read('Impact Shake',9)>0 || hasLocalImpact)){",
        "        var lastCandidate=Math.max(1,i);",
        "        while(lastCandidate<s.numKeys-1 && s.key(lastCandidate+1).time<=time+60*frame+1e-7)lastCandidate++;",
        "        for(var j=Math.min(lastCandidate,s.numKeys-1);j>=1;j--){",
        "            if(s.key(j+1).time+30*frame+5<time)break;",
        "            var seg=interval(j);",
        "            if(!seg || seg[1]>time+60*frame+1e-7)continue;",
        "            hit=shakeRow('h',j);",
        "            if(!read('Impact Shake',9))continue;",
        "            var onset=impactTime(j,seg);",
        "            if(onset<=time+1e-7 && (arrival===null || onset>arrival)){arrival=onset;hitKey=j;}",
        "            if(arrival!==null && s.key(j).time+30*frame<=arrival)break;",
        "        }",
        "    }",
        "    if(arrival!==null){",
        "        hit=shakeRow('h',hitKey);",
        "        var age=Math.max(0,time-arrival),len=read('Impact Duration',12);",
        "        if(len>0 && age<len){",
        "            var u=age/len,energy=read('Impact Strength',10)/100*Math.exp(-read('Impact Decay',13)*u)*(1-u*u);",
        "            var phase=age*read('Impact Speed',11)*2*Math.PI,amp=channel?[2,1,2.4]:[27,65,18];",
        "            for(axis=0;axis<3;axis++)",
        "                result[axis]+=energy*amp[axis]*Math.sin(phase*(1+axis*0.13)+hitKey*3.7+axis*2+channel);",
        "        }",
        "    }",
        "    return result;",
        "}",
        "return shake(resolve() || value);"
    ].join("\n");
    var zoomTag="// CameraMaster secondary zoom";
    var zoomSource=[
        "var s=thisLayer.parent.effect('Target')(1);",
        "if(s.numKeys<2 || thisLayer.parent.effect('CM Preview (0 = off)')(1).value>0)return value;",
        "var k=s.nearestKey(time),i=k.index-(k.time>time?1:0);",
        "if(i<1 || i>=s.numKeys)return value;",
        "var start=s.key(i).time,end=s.key(i+1).time,span=end-start;",
        "var m=cmSettings['t'+Math.round(start*1e6)+'_'+Math.round(end*1e6)]||cmSettings.global;",
        "if(m[2]===1 || s.key(i).value===s.key(i+1).value)return value;",
        "var room=Math.max(0,span-thisComp.frameDuration);",
        "var before=Math.min(room,m[0]),after=Math.min(room-before,m[1]);",
        "if(m[7]>=0)after=Math.min(room-before,Math.max(after,span-before-m[7]));",
        "var duration=span-before-after,u=(time-start-before)/duration;",
        "if(u<=0 || u>=1)return value;",
        "var diff=0;",
        "if(m[26] && m[31])diff-=m[27]/100*(1-Math.exp(-m[28]/duration*5))*u*(1-u);",
        "if(m[32] && m[38] && m[2]!==2){",
        "    var tail=Math.min(0.45,1.25/(Math.max(0.1,m[34])*duration));",
        "    if(u>1-tail){",
        "        var t=(u-1+tail)/tail;",
        "        diff+=m[33]/100*Math.sin(2*Math.PI*m[34]*duration*tail*t)*Math.exp(-m[35]*t)*(1-t*t);",
        "    }",
        "}",
        "var amount=thisProperty.valueAtTime(end-after)-thisProperty.valueAtTime(start+before);",
        "return Math.max(0.01,value+diff*amount);"
    ].join("\n");
    function continuitySettings(text){
        var match=/var cmMode=([0-3]),cmAxis=([0-2]);/.exec(text || "");
        return match?[Number(match[1]),Number(match[2])]:[0,1];
    }
    function expression(n,rotation,data,withShake,custom,hasTiming,continuity){
        var packed=packMotion(data || {global:defaults()}), zoom=rotation===2;
        if(zoom)return [zoomTag,"(function(){",packed[1],zoomSource,"})()"].join("\n");
        var hasLocalImpact=false;
        for(var key in data)if(data.hasOwnProperty(key) && key.indexOf("ht")===0){hasLocalImpact=true;break;}
        continuity=continuity || [0,1];
        return [packed[0],"(function(){",packed[1],easeSource,
            rotation?"var cmMode="+continuity[0]+",cmAxis="+continuity[1]+";\n"+rotationSource:"",
            "var hasLocalImpact="+hasLocalImpact+",hasTiming="+(!!hasTiming)+";",
            "var customSlots=["+(custom || [0]).join(",")+"];",
            "var count="+n+",channel="+(rotation?1:0)+",ctrl=thisLayer;",
            "var s=ctrl.effect('Target')(1), preview=ctrl.effect('CM Preview (0 = off)')(1).value;",
            "var d=Math.max(0.01,ctrl.effect('Distance')(1).value);",
            trajectorySource,withShake?shakeSource:"return resolve() || value;","})()"].join("\n");
    }
    function wireZoom(r,n,data){
        var active=false;
        for(var id in data)if(data.hasOwnProperty(id)){
            var m=data[id];
            if((m[26] && m[31]) || (m[32] && m[38]))active=true;
        }
        var cam;
        try{cam=ownedCamera(r.containingComp,r);}catch(err){if(active)throw err;return;}
        var z=cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom");
        var ours=z.expression.indexOf(zoomTag)===0;
        if(!active || !n){if(ours)z.expression="";return;}
        if(z.expression && !ours)fail("Zoom has a custom expression. Disable the Zoom effect option.");
        z.expression=expression(n,2,data);
        if(z.expressionError)fail(z.expressionError);
    }
    function distanceFlags(r,n){
        var custom=[0];
        for(var j=1;j<=n;j++){
            if(shotProperty(r,j))custom.push(2);
            else if(fx(r).property(LOCAL+j))custom.push(1);
            else custom.push(0);
        }
        return custom;
    }
    function updateContinuity(r,choice){
        var o=tr(r,"Orientation"),old=o.expression,ex=tr(r,"Position").expression;
        if(!choice && (!o.expressionEnabled || old.indexOf("var cmMode=")>=0))return;
        if(old.indexOf(motionPrefix)!==0 || ex.indexOf(motionPrefix)!==0 || !o.expressionEnabled){
            if(choice)fail("Add a target and enable the CameraMaster expressions first.");
            return;
        }
        var n=slots(comp(),r).length;
        if(!n)return;
        var next=expression(n,true,readMotion(r),!!fx(r).property("CM Camera Shake"),distanceFlags(r,n),
            !!fx(r).property("CM Automatic Timing"),choice || [0,1]);
        if(old===next)return;
        undo("Camera continuity",function(){
            stopPreview();
            try{
                o.expression=next;
                if(o.expressionError)fail(o.expressionError);
            }catch(err){o.expression=old;throw err;}
        });
    }
    function wire(r, n, data) {
        data=data || readMotion(r);
        var p=tr(r,"Position"),o=tr(r,"Orientation"),custom=distanceFlags(r,n);
        var hasShake=!!fx(r).property("CM Camera Shake"),hasTiming=!!fx(r).property("CM Automatic Timing");
        p.expression = n ? expression(n,false,data,hasShake,custom,hasTiming) : "";
        o.expression = n ? expression(n,true,data,hasShake,custom,hasTiming,continuitySettings(o.expression)) : "";
        wireZoom(r,n,data);
        if (p.expressionError || o.expressionError) fail(p.expressionError || o.expressionError);
    }
    function resetTransform(p, v) {
        if (!p) return;
        if (p.canSetExpression && p.expression) p.expression = "";
        while (p.numKeys) p.removeKey(p.numKeys);
        p.setValue(v);
    }
    function makeRig(c, source, two, lens) {
        var i=1, name, r, cam, zoom;
        do { name="CameraMaster_"+pad(i++); } while(c.layer(name+"_CTRL") || c.layer(name+"_CAM"));
        try {
            cam = source ? source.duplicate() : c.layers.addCamera(name+"_CAM",[c.width/2,c.height/2]);
            cam.locked=false;
            cam.name=name+"_CAM";
            cam.enabled=true;
            var copiedZoom=cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom");
            if(copiedZoom.expression.indexOf(zoomTag)===0)copiedZoom.expression="";
            cam.moveToBeginning();
            if (source) two=source.autoOrient===AutoOrientType.CAMERA_OR_POINT_OF_INTEREST;
            cam.autoOrient=two?AutoOrientType.CAMERA_OR_POINT_OF_INTEREST:AutoOrientType.NO_AUTO_ORIENT;
            var z=cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom");
            if (!source) z.setValue(c.width*lens/36);
            zoom=z.value;
            r=c.layers.addNull();
            r.name=name+"_CTRL";
            r.comment=[TAG,r.id,cam.id,r.source.id].join("|");
            r.threeDLayer=true;
            tr(r,"Anchor Point").setValue([0,0,0]);
            tr(r,"Position").setValue([c.width/2,c.height/2,-zoom]);
            control(r,TARGET,"Slider",1);
            control(r,DIST,"Slider",zoom);
            control(r,PREVIEW,"Slider",0);
            cam.setParentWithJump(r);
            var pos=tr(cam,"Position");
            if(pos.dimensionsSeparated) {
                for(i=0;i<3;i++) resetTransform(pos.getSeparationFollower(i),0);
                pos.dimensionsSeparated=false;
            }
            resetTransform(pos,[0,0,0]);
            if(two) resetTransform(tr(cam,"Anchor Point"),[0,0,zoom]);
            resetTransform(tr(cam,"Orientation"),[0,0,0]);
            resetTransform(tr(cam,"Rotate X"),0);
            resetTransform(tr(cam,"Rotate Y"),0);
            resetTransform(tr(cam,"Rotate Z"),0);
            return r;
        } catch(err) {
            if(cam) cam.remove();
            if(r) r.remove();
            throw err;
        }
    }
    // v0.1.2 stores the owning controller, camera and null source IDs.
    // Older rigs only have a controller tag and the standard camera name.
    function ownedCamera(c,r) {
        var meta=r.comment.split("|"), cam, i, l;
        if(meta.length===4 && Number(meta[1])===r.id){
            cam=app.project.layerByID(Number(meta[2]));
            if(cam instanceof CameraLayer && cam.containingComp.id===c.id &&
               cam.parent && cam.parent.id===r.id)return cam;
        }else if(r.comment===TAG && /^CameraMaster_\d+_CTRL$/.test(r.name)){
            var expected=r.name.replace(/_CTRL$/,"_CAM");
            for(i=1;i<=c.numLayers;i++){
                l=c.layer(i);
                if(l instanceof CameraLayer && l.parent && l.parent.id===r.id && l.name===expected){
                    if(cam)fail("Multiple cameras match this rig. Nothing deleted.");
                    cam=l;
                }
            }
            if(cam)return cam;
        }
        fail("Cannot verify the rig camera and parent. Nothing deleted.");
    }
    function quoted(text,name){
        return text.indexOf('"'+name+'"')>=0 || text.indexOf("'"+name+"'")>=0;
    }
    // Scan once on deletion, never while scrubbing. Check all Layer Control
    // keys, not just the reference at the current frame.
    function checkLinks(group,plan,local) {
        for(var j=1;j<=group.numProperties;j++){
            var p=group.property(j);
            if(p.propertyType!==PropertyType.PROPERTY){
                checkLinks(p,plan,local);
                continue;
            }
            if(local && p.propertyValueType===PropertyValueType.LAYER_INDEX){
                if(p.value===plan.r.index)return true;
                for(var k=1;k<=p.numKeys;k++)if(p.keyValue(k)===plan.r.index)return true;
            }
            if(!p.canSetExpression || !p.expression)continue;
            var code=p.expression;
            if(quoted(code,plan.src.name) && /footage\s*\(/.test(code))plan.keep=true;
            if((local || quoted(code,plan.c.name)) && /layer\s*\(/.test(code) &&
                (quoted(code,plan.r.name) || new RegExp("layer\\s*\\(\\s*"+plan.r.index+"\\s*\\)").test(code)))return true;
        }
        return false;
    }
    function layerLinks(l,plan,local){
        // Layer.numProperties only enumerates indexed groups. Transforms
        // and several other expression-bearing groups are addressable by name.
        if(checkLinks(l,plan,local))return true;
        var groups=["ADBE Transform Group","ADBE Text Properties","ADBE Root Vectors Group",
            "ADBE Camera Options Group","ADBE Light Options Group","ADBE Audio Group"];
        for(var i=0;i<groups.length;i++){
            var group=l.property(groups[i]);
            if(group && checkLinks(group,plan,local))return true;
        }
        return false;
    }
    function deletionPlan(c,r) {
        var cam=ownedCamera(c,r),src=r.source,meta=r.comment.split("|");
        if(cam.locked || r.locked)fail("Unlock the rig camera and controller first.");
        if(!src || !(src instanceof FootageItem) || !(src.mainSource instanceof SolidSource))
            fail("Cannot verify the controller null source.");
        var plan={c:c,r:r,cam:cam,src:src,keep:meta.length===4 && Number(meta[3])!==src.id};
        for(var i=1;i<=app.project.numItems;i++){
            var item=app.project.item(i);
            if(!(item instanceof CompItem))continue;
            var local=item.id===c.id;
            for(var j=1;j<=item.numLayers;j++){
                var l=item.layer(j);
                if(l.id===cam.id || l.id===r.id)continue;
                if(l instanceof AVLayer && l.source && l.source.id===src.id)plan.keep=true;
                if((local && ((l.parent && l.parent.id===r.id) ||
                    (l instanceof AVLayer && l.trackMatteLayer && l.trackMatteLayer.id===r.id))) ||
                    layerLinks(l,plan,local))
                    fail("Controller used by "+item.name+" / "+l.name+". Nothing deleted.");
            }
        }
        return plan;
    }
    function removeRig(plan) {
        undo("Delete Camera",function(){
            plan.cam.remove();
            plan.r.remove();
            // Read usedIn again after layer removal, including other comps.
            if(!plan.keep && plan.src.usedIn.length===0)plan.src.remove();
            else plan.keep=true;
        });
    }
    function deleteCamera(){
        var c=comp(),r=current(),plan=deletionPlan(c,r);
        removeRig(plan);
        refresh();
        status.text=plan.keep?"Rig deleted. Null source retained.":"Rig and unused null source deleted.";
    }
    function slots(c,r) {
        var a=[],i=1;
        while (fx(r).property(SLOT+i)) {
            var index=prop(r,SLOT+i).value;
            // A deleted Layer Control target can resolve to its own controller.
            a.push(index && index!==r.index ? c.layer(index) : null);
            i++;
        }
        return a;
    }
    function slotLabel(r,slot,l){
        var marked=savedDistance(r,slot)>0;
        return pad(slot)+(marked?" *  ":"    ")+(eligible(l)?l.name:"[ missing or not 3D ]");
    }
    // Slot identity is independent of layer identity. Remap native controls in
    // two passes so swaps and repeated references never overwrite one another.
    function remapDistances(r,order,old,prefix){
        var names=[],i;
        for(i=1;i<=old;i++){
            var e=fx(r).property(prefix+i);
            if(e){
                e.name="CM moving "+r.id+"."+i;
                names[i]=e.name;
            }
        }
        for(i=0;i<order.length;i++){
            var src=order[i];
            if(names[src]){
                fx(r).property(names[src]).name=prefix+(i+1);
                names[src]=null;
            }
        }
        for(i=1;i<=old;i++)if(names[i])fx(r).property(names[i]).remove();
    }
    function writeSlots(c,r,a,order) {
        stopPreview();
        var old=slots(c,r).length,i,data=readMotion(r);
        if(order){
            var moved={};
            for(var id in data)if(data.hasOwnProperty(id)){
                var match=/^f(\d+)(_\d+)$/.exec(id);
                if(!match)moved[id]=data[id];
                else for(i=0;i<order.length;i++)if(order[i]===Number(match[1]))
                    moved["f"+(i+1)+match[2]]=data[id];
            }
            data=moved;
        }
        if(order){remapDistances(r,order,old,LOCAL);remapDistances(r,order,old,SHOT);}
        for(i=old;i>a.length;i--) fx(r).property(SLOT+i).remove();
        for(i=0;i<a.length;i++) {
            var name=SLOT+(i+1), index=a[i]?a[i].index:0;
            if(i>=old) control(r,name,"Layer",index);
            else prop(r,name).setValue(index);
        }
        prop(r,PREVIEW).setValue(0);
        wire(r,a.length,data);
    }

    // Panel state holds IDs rather than layer references across undo/project changes.
    var win=host instanceof Panel?host:new Window("palette","CameraMaster",undefined,{resizeable:true});
    win.orientation="column";
    win.alignChildren=["fill","top"];
    win.spacing=6;
    win.margins=10;
    function row(parent) {
        var g=parent.add("group");
        g.spacing=4;
        g.alignChildren=["fill","center"];
        return g;
    }
    function button(g,label,fn,tip) {
        var b=g.add("button",undefined,label);
        b.preferredSize.width=Math.max(42, label.length*7+18);
        if(tip)b.helpTip=tip;
        b.onClick=function(){run(fn);};
        return b;
    }
    function arrowStep(keys){
        return keys.shiftKey ? (keys.metaKey || keys.ctrlKey ? 50 : 10) : 1;
    }
    function field(g,v,width) {
        var edit=g.add("edittext",undefined,v);
        edit.preferredSize=[width,23];edit.minimumSize=[Math.min(38,width),22];
        edit.onActivate=function(){edit.original=edit.text;};
        edit.addEventListener("keydown",function(ev){
            if(ev.keyName==="Escape" && edit.original!==undefined){
                ev.preventDefault();edit.text=edit.original;edit.active=false;
            }
        });
        var arrows=edit.arrows=g.add("group");
        arrows.orientation="column";arrows.spacing=0;
        function arrow(glyph,dir){
            var b=button(arrows,glyph,function(){
                if(!edit.enabled || !edit.text.length)return;
                var value=Number(edit.text),limits=edit.limits();
                if(!isFinite(value))fail("Enter a numeric value.");
                var next=value+dir*arrowStep(ScriptUI.environment.keyboardState);
                next=Math.max(limits[0],Math.min(limits[1],next));
                if(next!==value)edit.applyValue(Number(shortNum(next)));
            },"Click for 1, Shift for 10, Cmd/Ctrl + Shift for 50.");
            b.preferredSize=b.minimumSize=b.maximumSize=[24,14];
            b.graphics.font=ScriptUI.newFont(b.graphics.font.name,"REGULAR",9);
        }
        arrow("▲",1);arrow("▼",-1);
        return edit;
    }
    function run(fn) {
        try { status.text=""; fn(); }
        catch(e) { status.text=e.message || String(e); status.helpTip=String(e); }
    }
    function number(e) {
        var v=Number(e.text);
        if(!isFinite(v)||v<=0)fail("Enter a positive number.");
        return v;
    }
    win.add("statictext",undefined,"CameraMaster     /     0.7.2");
    // Native ScriptUI tabbed panels can collapse to a menu at narrow widths.
    var strip=row(win),activePage=null;
    strip.spacing=1;
    var g=row(win), rigs=g.add("dropdownlist"), ids=[], compId;
    rigs.preferredSize.width=155;
    var refreshButton=button(g,"Refresh Scene",updateCamera,"Apply Rig settings to the selected camera and refresh the scene. Deselect cameras to refresh only.");
    var pages=win.add("group");
    pages.orientation="stack";
    pages.alignChildren=["fill","fill"];
    pages.alignment=["fill","fill"];
    pages.preferredSize=[330,654];
    function selectPage(t){
        if(activePage===t)return;
        if(activePage===targetsTab && previewState){stopPreview();lastTime=null;}
        activePage=t;
        for(var i=0;i<pages.children.length;i++){
            pages.children[i].visible=pages.children[i]===t;
            if(win.visible)strip.children[i].notify("onDraw");
        }
        watchKeys();
        if((t===motionTab || t===effectsTab) && rigs.selection)run(draw);
    }
    function page(name){
        var t=pages.add("group");
        var tab=strip.add("button",undefined,name);
        tab.alignment=["fill","center"];
        tab.preferredSize=[name==="Rig"?34:54,28];
        tab.minimumSize=[name==="Rig"?28:48,28];
        tab.graphics.font=ScriptUI.newFont(tab.graphics.font.name,"REGULAR",12);
        tab.onClick=function(){selectPage(t);};
        tab.onDraw=function(){
            var gr=this.graphics,w=this.size.width,h=this.size.height;
            var active=activePage===t, size=gr.measureString(name);
            function rect(y,height,color){
                gr.newPath();
                gr.rectPath(0,y,w,height);
                gr.fillPath(gr.newBrush(gr.BrushType.SOLID_COLOR,color));
            }
            rect(0,h,active?[0.24,0.24,0.24,1]:[0.16,0.16,0.16,1]);
            if(active)rect(h-2,2,[0.35,0.68,1,1]);
            var ink=gr.newPen(gr.PenType.SOLID_COLOR,active?[1,1,1,1]:[0.8,0.8,0.8,1],1);
            gr.drawString(name,ink,Math.round((w-size.width)/2),Math.round((h-size.height)/2)-1);
        };
        t.orientation="column";
        t.alignChildren=["fill","top"];
        t.margins=7;
        t.spacing=6;
        return t;
    }
    function note(t,text){
        var label=t.add("statictext",undefined,text,{multiline:true});
        label.preferredSize=[240,58];
    }
    var rigTab=page("Rig"), targetsTab=page("Targets"), motionTab=page("Motion");
    var effectsTab=page("Effects"), presetsTab=page("Presets");
    rigTab.add("statictext",undefined,"Camera type and focal length");
    g=row(rigTab);
    var nodes=g.add("dropdownlist",undefined,["One-node","Two-node"]);
    nodes.selection=1;
    var lenses=g.add("dropdownlist",undefined,["15 mm","20 mm","24 mm","28 mm","35 mm","50 mm","80 mm","135 mm","200 mm","Custom"]);
    lenses.selection=5;
    var mm=field(g,"50",45);
    g.add("statictext",undefined,"mm");
    mm.limits=function(){return [0.01,10000];};
    mm.applyValue=function(v){mm.text=shortNum(v);};
    mm.arrows.enabled=mm.enabled=false;
    lenses.onChange=function(){
        mm.arrows.enabled=mm.enabled=lenses.selection.index===9;
        if(!mm.enabled)mm.text=String(parseFloat(lenses.selection.text));
    };
    g=row(rigTab);
    button(g,"Create Camera",function(){create(false);},"Create an empty rig with a new camera.");
    var updateButton=button(g,"Update Camera",updateCamera,"Apply the lens and node type to the selected timeline camera in place.");
    g=row(rigTab);
    button(g,"Copy Camera",function(){create(true);},"Rig a duplicate of the selected camera.");
    note(rigTab,"Copy Camera uses the selected camera’s lens and node type. The original stays untouched.");
    button(row(rigTab),"Delete Camera",deleteCamera,"Delete the selected rig and clean up its unused null source.");
    function divider(parent){
        var line=parent.add("panel");
        line.alignment=["fill","top"];
        line.minimumSize.height=line.maximumSize.height=1;
    }
    function editButton(parent,label,op,tip){
        var b=button(parent,label,function(){edit(op);},tip);
        b.alignment=["fill","center"];
        b.preferredSize.width=80;
        return b;
    }
    function icon(parent,glyph,tip,fn){
        var b=button(parent,glyph,fn,tip);
        b.preferredSize=[38,28];
        b.minimumSize=[34,26];
        b.graphics.font=ScriptUI.newFont(b.graphics.font.name,"REGULAR",16);
        return b;
    }
    // Draw the symbols directly so the bar and slash don't depend on font coverage.
    function symbol(parent,kind,tip,fn){
        var b=button(parent,"",fn,tip);
        var compact=parent===orderButtons, scale=compact?0.75:1;
        b.minimumSize=b.maximumSize=b.preferredSize=compact?[29,21]:[38,28];
        b.onDraw=function(){
            var gr=this.graphics,x=this.size.width/2,y=this.size.height/2;
            gr.drawOSControl();
            var ink=this.enabled?[0.9,0.9,0.9,1]:[0.48,0.48,0.48,1];
            function line(points,color,width){
                gr.newPath();
                gr.moveTo(x+scale*points[0],y+scale*points[1]);
                for(var i=2;i<points.length;i+=2)gr.lineTo(x+scale*points[i],y+scale*points[i+1]);
                gr.strokePath(gr.newPen(gr.PenType.SOLID_COLOR,color,width*scale));
            }
            function arrow(offset,d,bar){
                line([offset,-8*d,offset,(bar?5:8)*d],ink,2);
                line([offset-5,-2*d,offset,-8*d,offset+5,-2*d],ink,2);
                if(bar)line([-7,8*d,7,8*d],ink,2);
            }
            if(kind==="reverse"){arrow(-7,1,false);arrow(7,-1,false);}
            else if(kind==="key" || kind==="delete"){
                line([0,-9,9,0,0,9,-9,0,0,-9],ink,2);
                if(kind==="delete"){
                    line([-10,10,10,-10],[0.16,0.16,0.16,1],5);
                    line([-10,10,10,-10],ink,2);
                }
            }else arrow(0,kind==="up" || kind==="top"?1:-1,kind==="top" || kind==="bottom");
        };
        return b;
    }
    var addRow=row(targetsTab), removeRow=row(targetsTab);
    editButton(addRow,"Add","add","Append selected 3D layers.");
    editButton(addRow,"Add All","all","Select and append every unlocked eligible layer in timeline order.");
    editButton(addRow,"Replace","replace","Replace the selected slot with one selected 3D layer.");
    editButton(removeRow,"Remove","remove","Remove selected target entries.");
    editButton(removeRow,"Remove All","clear","Clear the list without deleting source layers.");
    divider(targetsTab);
    targetsTab.spacing=2;
    targetsTab.margins=[7,0,7,5];
    var listHead=row(targetsTab);
    listHead.add("statictext",undefined,"Target Layers");
    button(listHead,"Select Layer",selectLayer);
    var listRow=row(targetsTab);
    listRow.alignment=["fill","fill"];
    var list=listRow.add("listbox",undefined,[],{multiselect:true});
    list.alignment=["fill","fill"];
    list.preferredSize=[210,121];
    list.minimumSize=[100,94];
    list.helpTip="Double-click to preview. Moving the playhead discards unsaved framing.";
    var orderButtons=listRow.add("group");
    orderButtons.orientation="column";
    orderButtons.alignment=["right","center"];
    orderButtons.spacing=4;
    symbol(orderButtons,"top","Move to Top",function(){edit("top");});
    symbol(orderButtons,"up","Move Up",function(){edit("up");});
    symbol(orderButtons,"down","Move Down",function(){edit("down");});
    symbol(orderButtons,"bottom","Move to Bottom",function(){edit("bottom");});
    symbol(orderButtons,"reverse","Reverse Order",function(){edit("reverse");});

    divider(targetsTab);
    g=row(targetsTab);
    g.add("statictext",undefined,"Global Distance (px)");
    var distance=field(g,"",80);
    distance.limits=function(){return [0.01,1000000];};
    distance.applyValue=function(v){distance.text=shortNum(v);};
    function setDistance(){
        var r=current(),v=number(distance);
        undo("Distance",function(){
            var p=prop(r,DIST);
            if(p.numKeys)p.setValueAtTime(comp().time,v);else p.setValue(v);
        });
        syncDistance();
        status.text="Global distance updated.";
    }
    button(g,"Apply",setDistance);
    var distanceRow=row(targetsTab);
    var overrideDistance=distanceRow.add("checkbox",undefined,"Override Distance");
    var localDistance=field(distanceRow,"",65);
    distanceRow.add("statictext",undefined,"px");
    // Let ScriptUI capture and track the pointer, including outside the thumb.
    var distanceSlider=targetsTab.add("slider",undefined,1,0.01,5000);
    distanceSlider.preferredSize.height=18;
    distanceSlider.helpTip="Drag to adjust the target distance.";
    var frameRow=row(targetsTab);
    var frameMode=frameRow.add("dropdownlist",undefined,["Manual Distance","Fit","Fill"]);
    var percentages=[25,50,75,90,100,110,125,150,175,200,250,300,400];
    var frameScale=frameRow.add("dropdownlist",undefined,[]);
    for(var fi=0;fi<percentages.length;fi++)frameScale.add("item",percentages[fi]+"%");
    frameMode.helpTip="Fit shows the entire layer. Fill covers the frame and may crop edges.";
    frameScale.helpTip="Below 100% leaves more room. Above 100% moves closer.";
    frameMode.onChange=frameScale.onChange=function(){
        if(syncingDistance || !frameMode.selection || !frameScale.selection)return;
        run(function(){
            try{
                var mode=frameMode.selection.index;
                if(!mode){editDistance("manual",number(localDistance));return;}
                var pct=percentages[frameScale.selection.index]*(mode===1?1:-1);
                undo("Frame target",function(){
                    var fit=measureFrame(current(),selected()[0]+1,pct);
                    editDistance("fit",fit.distance,fit.frame);
                });
            }finally{syncDistance();}
        });
    };
    divider(targetsTab);
    var shotsHead=row(targetsTab);
    shotsHead.add("statictext",undefined,"Camera Shots");
    var shots=targetsTab.add("listbox",undefined,[],{
        numberOfColumns:3,showHeaders:true,columnTitles:["Time","Target","Distance"],
        columnWidths:[82,100,71]
    });
    shots.preferredSize=[235,94];shots.minimumSize=[120,70];
    shots.helpTip="Select a shot to move the playhead and load its framing.";
    var nav=row(targetsTab);
    icon(nav,"≤","First shot",function(){step(-Infinity);});
    icon(nav,"<","Previous shot",function(){step(-1);});
    var counter=nav.add("statictext { text:'0 / 0', justify:'center' }");
    counter.preferredSize.width=65;
    icon(nav,">","Next shot",function(){step(1);});
    icon(nav,"≥","Last shot",function(){step(Infinity);});
    var keyRow=row(targetsTab);
    var addButton=button(keyRow,"Add Shot",function(){saveShot(false);});
    var updateButton=button(keyRow,"Update Shot",function(){saveShot(true);});
    var deleteButton=button(targetsTab,"Delete Shot",deleteKey);
    addButton.enabled=updateButton.enabled=deleteButton.enabled=nav.enabled=false;
    var syncingShots=false,lastSignature="",lastTime=null;
    var distanceDrag=null,dragTask=null,dragName="cmDrag_"+new Date().getTime();
    function clearDragTask(){
        if(dragTask!==null)app.cancelTask(dragTask);
        dragTask=null;
        delete $.global[dragName];
    }
    function validDistanceDrag(){
        var drag=distanceDrag,idx=selected();
        return drag && isValid(drag.comp) && app.project.activeItem===drag.comp &&
            drag.comp.time===drag.time && activePage===targetsTab && rigs.selection &&
            ids[rigs.selection.index]===drag.rig && idx.length===1 && idx[0]===drag.index;
    }
    var syncingDistance=false;
    function syncDistance(){
        if(syncingDistance)return;
        syncingDistance=true;
        try{
            var idx=selected(),r=rigs.selection?current():null;
            var slot=r && idx.length===1?idx[0]+1:0;
            var globalValue=r?prop(r,DIST).value:0;
            var saved=r?savedDistance(r,slot):0;
            var draft=slot?draftFor(r,slot):null;
            if(draft)saved=draft.value;
            var v=saved>0?saved:Math.max(0.01,globalValue);
            var shot=slot?shotProperty(r,slot):null,k=shot?keyAt(shot,comp().time):0;
            var frame=draft?draft.frame:(saved>0?readMotion(r)[frameID(slot,k)]:null);
            frameMode.enabled=!!slot;
            frameMode.selection=frame?(frame[0]>0?1:2):0;
            frameScale.enabled=!!frame;
            for(var j=0;j<percentages.length;j++)if(percentages[j]===(frame?Math.abs(frame[0]):100))frameScale.selection=j;
            overrideDistance.enabled=!!slot;
            overrideDistance.value=saved>0;
            localDistance.arrows.enabled=localDistance.enabled=distanceSlider.enabled=saved>0;
            localDistance.text=slot?shortNum(v):"";
            distanceSlider.maxvalue=Math.max(5000,Math.ceil(globalValue*2),Math.ceil(v));
            distanceSlider.value=v;
        }finally{syncingDistance=false;}
    }
    // A shot key is attached to one entry at one Target key time.
    function shotProperty(r,slot){
        return fx(r).property(SHOT+slot)?prop(r,SHOT+slot):null;
    }
    function savedDistance(r,slot){
        if(!slot || !fx(r).property(LOCAL+slot))return 0;
        var shot=shotProperty(r,slot),k=shot?keyAt(shot,comp().time):0;
        return k?shot.keyValue(k):prop(r,LOCAL+slot).value;
    }
    // Index zero holds the entry default. Positive indices follow the existing
    // Shot Distance keys, so moving a paired visit also moves its snapshot.
    function frameID(slot,k){return "f"+slot+"_"+k;}
    function shiftFrames(data,slot,start,end,step){
        var changed=false;
        for(var j=start;step>0?j>=end:j<=end;j-=step){
            var id=frameID(slot,j);
            if(data[id]){
                data[frameID(slot,j+step)]=data[id];
                delete data[id];changed=true;
            }
        }
        return changed;
    }
    function measureFrame(r,slot,pct){
        var c=r.containingComp,t=c.time,index=prop(r,SLOT+slot).value;
        var layer=index?c.layer(index):null;
        if(!layer || !layer.threeDLayer || layer.nullLayer || !layer.sourceRectAtTime ||
           (typeof ThreeDModelLayer!=="undefined" && layer instanceof ThreeDModelLayer))
            fail("Choose a visible 3D layer with bounds or use Manual Distance.");
        var rect=layer.sourceRectAtTime(t,false),anchor=tr(layer,"Anchor Point").valueAtTime(t,false);
        var zoom=ownedCamera(c,r).property("ADBE Camera Options Group").property("ADBE Camera Zoom").valueAtTime(t,false);
        // Sample the full parent transform once. Never leave a measuring effect on the rig.
        // Measure actual point separations to handle non-unit layer scales.
        var probe=fx(r).addProperty("ADBE Point3D Control"),scale;
        try{
            var p=probe.property(1);
            p.expression="var L=thisComp.layer("+index+"),O=L.toWorld([0,0,0]);[length(O,L.toWorld([100,0,0]))/100,length(O,L.toWorld([0,100,0]))/100,length(O,L.toWorld([0,0,100]))/100];";
            scale=p.valueAtTime(t,false);
            if(p.expressionError)fail(p.expressionError);
        }finally{probe.remove();}
        var w=rect.width*scale[0]/c.width,h=rect.height*scale[1]/c.height;
        var distance=zoom*(pct>0?Math.max(w,h):Math.min(w,h))*100/Math.abs(pct);
        if(!(w>0 && h>0 && scale[2]>0 && distance>=0.01 && distance<=1000000))
            fail("Cannot frame these bounds. Use Manual Distance.");
        return {distance:distance,frame:[pct,(rect.left+rect.width/2-anchor[0])*scale[0],
            (rect.top+rect.height/2-anchor[1])*scale[1],-(anchor[2]||0)*scale[2]]};
    }
    function removeShot(r,slot,t){
        var shot=shotProperty(r,slot),k=shot?keyAt(shot,t):0;
        if(!k)return;
        var data=readMotion(r),id=frameID(slot,k),was=data[id];
        delete data[id];
        var shifted=shiftFrames(data,slot,k+1,shot.numKeys,-1);
        shot.removeKey(k);
        if(was || shifted)wire(r,list.items.length,data);
    }
    function setShot(r,slot,t,draft){
        if(slot!==Math.floor(slot))return;
        var v=savedDistance(r,slot),shot=shotProperty(r,slot);
        var data=readMotion(r),k=shot?keyAt(shot,t):0,frame=data[frameID(slot,k)],fit;
        var oldFrame=k && frame;
        if(draft){v=draft.value;frame=draft.frame;}
        if(frame && v>0){
            fit=measureFrame(r,slot,frame[0]);v=fit.distance;
            shot=shotProperty(r,slot);
        }
        if(!shot){
            if(!fx(r).property(LOCAL+slot))control(r,LOCAL+slot,"Slider",0);
            control(r,SHOT+slot,"Slider",0);
            shot=shotProperty(r,slot);
        }
        shot.setValueAtTime(t,v);
        var next=keyAt(shot,t),shifted=!k && shiftFrames(data,slot,shot.numKeys-1,next,1);
        if(fit)data[frameID(slot,next)]=fit.frame;
        else delete data[frameID(slot,next)];
        if(shot.numKeys===1 || shifted || fit || oldFrame)wire(r,list.items.length,data);
    }
    function draftFor(r,slot){
        var state=previewState;
        if(state && state.r.id===r.id && state.slot===slot && state.time===r.containingComp.time)
            return state.draft;
        return null;
    }
    function editDistance(op,v,frame,dragging){
        var r=current(),idx=selected();
        if(idx.length!==1)fail("Select one target entry.");
        var slot=idx[0]+1,draft=draftFor(r,slot);
        var saved=draft?draft.value:savedDistance(r,slot);
        if(op==="enable")v=Math.abs(saved) || prop(r,DIST).value;
        if(op==="disable")v=-Math.abs(saved);
        if(!isFinite(v) || (op!=="disable" && v<0.01))fail("Distance must be at least 0.01 px.");
        // Preview controls are unkeyed. Only saveShot writes to the animation.
        undo("Preview framing",function(){
            if(!draft)stopPreview();
            if(!fx(r).property(DRAFT))control(r,DRAFT,"Slider",0);
            if(!fx(r).property(OFFSET))control(r,OFFSET,"Point3D",[0,0,0]);
            if(tr(r,"Position").expression.indexOf(DRAFT)<0)wire(r,list.items.length);
            prop(r,DRAFT).setValue(v);
            prop(r,OFFSET).setValue(frame?frame.slice(1):[0,0,0]);
            if(!draft)previewAt(r,slot,true);
            previewState.draft={value:v,frame:frame || null};
        });
        if(!dragging)syncDistance();
        status.text="Preview only. Click "+(keyAt(prop(r,TARGET),comp().time)?"Update":"Add")+" Shot to save.";
    }
    overrideDistance.onClick=function(){run(function(){editDistance(overrideDistance.value?"enable":"disable");});};
    localDistance.limits=function(){return [0.01,1000000];};
    localDistance.applyValue=function(v){editDistance("set",v);};
    localDistance.onChange=function(){run(function(){editDistance("set",number(localDistance));});};
    function sliderDistance(){
        return Math.max(0.01,Math.round(distanceSlider.value*100)/100);
    }
    function previewDistanceDrag(){
        if(validDistanceDrag())run(function(){editDistance("set",sliderDistance(),null,true);});
    }
    distanceSlider.onChanging=function(){
        if(syncingDistance || !this.enabled)return;
        if(!distanceDrag){
            var idx=selected(),c=app.project.activeItem;
            if(idx.length!==1 || !rigs.selection || !(c instanceof CompItem))return;
            distanceDrag={comp:c,time:c.time,rig:ids[rigs.selection.index],index:idx[0]};
        }
        localDistance.text=shortNum(sliderDistance());
        // Do not change the native thumb or its range while it is being dragged.
        // Let AE sample the latest value when it can process a preview.
        if(dragTask===null){
            $.global[dragName]=function(){
                dragTask=null;delete $.global[dragName];
                previewDistanceDrag();
            };
            dragTask=app.scheduleTask("if($.global."+dragName+") $.global."+dragName+"();",33,false);
        }
    };
    distanceSlider.onChange=function(){
        if(syncingDistance)return;
        var commit=this.enabled && (!distanceDrag || validDistanceDrag());
        clearDragTask();distanceDrag=null;
        run(function(){
            if(commit)editDistance("set",sliderDistance());
            else{stopPreview();syncDistance();}
        });
    };
    syncDistance();
    // Motion and Effects share the same transition overrides. Row zero sets rig defaults.
    motionTab.spacing=2;motionTab.margins=[7,2,7,2];
    // Keep rig-wide rotation outside the stack of per-transition editors.
    var continuityPane=column(motionTab,false);
    continuityPane.spacing=1;
    var continuityHeader=row(continuityPane);
    var continuityTitle=continuityHeader.add("statictext",undefined,"Camera Continuity");
    continuityTitle.alignment=["fill","center"];
    continuityTitle.helpTip="Rotation settings apply to the whole rig.";
    var continuityReset=button(continuityHeader,"Reset",function(){setContinuity([0,1]);},"Reset rig rotation to Shortest Path.");
    continuityReset.preferredSize=[58,22];
    var continuityRow=row(continuityPane);
    var rotationPath=continuityRow.add("dropdownlist",undefined,
        ["Shortest Path","Maintain Direction","Clockwise","Counterclockwise"]);
    rotationPath.alignment=["fill","center"];
    rotationPath.preferredSize.width=162;
    var rotationAxis=continuityRow.add("dropdownlist",undefined,["X Axis","Y Axis","Z Axis"]);
    rotationAxis.preferredSize.width=83;
    rotationAxis.helpTip="World axis for Clockwise and Counterclockwise.";
    divider(motionTab);
    var transitions=motionTab.add("listbox",undefined,[],{multiselect:true});
    transitions.alignment=["fill","top"];
    transitions.preferredSize=[240,108];transitions.minimumSize.height=108;
    transitions.helpTip="Select one or more moves. Double-click to jump to the starting key. * marks overrides.";
    var toolsRow=row(motionTab),clipboard=null;
    function action(text,op,tip){
        var b=button(toolsRow,text,function(){changeMotion(op);},tip);
        b.preferredSize.width=52;
        return b;
    }
    action("Copy","copy","Copy the first selected transition's settings.");
    action("Paste","paste","Paste settings to the selection.");
    action("Reset","reset","Restore inherited settings or reset global defaults.");
    action("All","all","Use the first selection as global defaults and clear individual overrides.");
    var motionBar=row(motionTab);
    var override=motionBar.add("checkbox",undefined,"Override Global");
    var modePicker=motionBar.add("dropdownlist",undefined,["Timing","Path"]);
    modePicker.selection=0;
    var pane=motionTab.add("group");
    pane.orientation="stack";pane.alignChildren=["fill","top"];
    var editor=pane.add("group");
    editor.orientation="column";editor.alignChildren=["fill","top"];editor.spacing=2;
    var timingRow=row(editor),behavior=timingRow.add("dropdownlist",undefined,["Move","Cut","Fly Through"]);
    behavior.helpTip="Fly Through keeps moving at the destination. Set holds to zero first.";
    var spanLabel=timingRow.add("statictext",undefined,"");
    spanLabel.preferredSize.width=153;
    var updating=false, motionRows=[],motionData={},motionRig=null,graph=null;
    function shortNum(x){return String(Math.round(x*10000)/10000);}
    function numeric(label,op,parent){
        var line=row(parent || editor),caption=line.add("statictext",undefined,label);
        caption.preferredSize.width=op===62?92:(op===34?82:72);
        var slider=line.add("slider",undefined,0,0,100);
        slider.alignment=["fill","center"];slider.preferredSize.width=(op==="out" || op==="in")?47:75;slider.minimumSize.width=32;
        var input=field(line,"0",54);
        if(op==="out" || op==="in"){
            // Reserve only the measured label width. Let the slider take the spare room.
            line.spacing=1;
            var width=Math.ceil(caption.graphics.measureString("Ease out %").width)+3;
            line.alignChildren=["left","center"];
            caption.preferredSize.width=width;
            caption.alignment=input.alignment=input.arrows.alignment=["left","center"];
            line.preferredSize=[220,28];
            input.preferredSize=[54,23];
            input.arrows.preferredSize=[24,28];
            input.maximumSize=[54,23];input.arrows.maximumSize=[24,28];
        }
        function update(x){
            if(updating)return;
            run(function(){
                if(!isFinite(x)){syncMotion();fail("Enter a numeric value.");}
                changeMotion(op,x);
            });
        }
        input.limits=function(){return [slider.minvalue,slider.maxvalue];};
        input.applyValue=update;
        slider.onChanging=slider.onChange=function(){if(!updating)update(slider.value);};
        input.onChange=function(){if(!updating)update(Number(input.text));};
        return {line:line,slider:slider,input:input,set:function(v,max,enabled){
            slider.maxvalue=Math.max(0.00001,max);
            slider.value=v;
            input.text=shortNum(v);
            line.enabled=enabled;
        }};
    }
    var beforeUI=numeric("Hold before","before"),travelUI=numeric("Travel","travel");
    var afterUI=numeric("Hold after","after");
    divider(editor);
    var easeRow=row(editor);
    easeRow.add("statictext",undefined,"Easing");
    var easeMenu=easeRow.add("dropdownlist",undefined,["Linear","Native Keyframes","Ease In","Ease Out","Ease In/Out","Exponential","Custom"]);
    easeMenu.preferredSize.width=150;
    var curve=editor.add("button",undefined,"");
    curve.preferredSize=[230,54];
    var easeControls=row(editor),easeFields=column(easeControls,false);
    easeFields.alignment=["fill","center"];easeFields.spacing=2;
    var outUI=numeric("Ease out %","out",easeFields),inUI=numeric("Ease in %","in",easeFields);
    // Filled outlines from Documentation/icons/link.svg, centered at 24 px high.
    var linkShape=[[5.02,-7,5.02,0.19,4.95,1.06,4.73,1.87,4.39,2.63,3.93,3.32,3.37,3.92,3.17,4.09,2.95,4.25,2.3,4.66,1.58,4.96,0.81,5.15,0,5.22,-0.78,5.16,-1.53,4.98,-2.23,4.69,-2.87,4.31,-2.93,4.24,-2.95,4.15,-2.95,2.44,-2.83,2.26,-2.61,2.31,-2.09,2.83,-1.47,3.22,-0.76,3.47,0,3.56,0.74,3.48,1.42,3.24,2.03,2.88,2.55,2.39,2.95,1.81,3.18,1.3,3.32,0.76,3.37,0.19,3.37,-6.88,3.26,-7.75,2.95,-8.55,2.47,-9.25,1.84,-9.8,1.08,-10.19,0.23,-10.36,-0.72,-10.29,-1.58,-9.98,-2.3,-9.45,-2.87,-8.76,-3.24,-7.93,-3.37,-7,-3.37,-4.55,-3.39,-4.47,-3.44,-4.4,-3.9,-3.98,-4.31,-3.5,-4.66,-2.98,-4.88,-2.9,-5.02,-3.09,-5.02,-6.85,-4.95,-7.71,-4.75,-8.53,-4.42,-9.29,-3.99,-9.99,-3.45,-10.61,-2.82,-11.14,-2.11,-11.55,-1.33,-11.84,-0.49,-12,0.49,-12,1.41,-11.82,2.27,-11.48,3.04,-11,3.71,-10.38,4.26,-9.66,4.67,-8.84,4.93,-7.95,5.02,-7],[5.02,3.08,5.02,6.85,4.95,7.71,4.75,8.53,4.42,9.3,3.98,10,3.44,10.62,2.81,11.14,2.1,11.55,1.32,11.85,0.48,12,-0.5,12,-1.42,11.82,-2.28,11.48,-3.04,10.99,-3.71,10.38,-4.26,9.66,-4.67,8.84,-4.93,7.95,-5.02,7,-5.02,-0.19,-4.95,-1.06,-4.73,-1.88,-4.39,-2.63,-3.93,-3.32,-3.37,-3.91,-3.17,-4.09,-2.95,-4.25,-2.3,-4.66,-1.58,-4.96,-0.81,-5.15,0,-5.21,0.78,-5.15,1.53,-4.98,2.23,-4.69,2.87,-4.31,2.93,-4.24,2.95,-4.15,2.95,-2.44,2.83,-2.26,2.61,-2.32,2.09,-2.83,1.47,-3.22,0.76,-3.47,0,-3.56,-0.74,-3.48,-1.42,-3.24,-2.03,-2.87,-2.55,-2.39,-2.95,-1.81,-3.18,-1.31,-3.32,-0.76,-3.37,-0.19,-3.37,6.88,-3.26,7.75,-2.95,8.55,-2.47,9.25,-1.84,9.8,-1.08,10.19,-0.23,10.36,0.72,10.29,1.57,9.98,2.3,9.45,2.87,8.76,3.24,7.93,3.37,7,3.37,5.01,3.47,4.53,3.75,4.13,4.24,3.59,4.66,2.98,4.88,2.9,5.02,3.08]];
    var strengthsLinked=false;
    var linked=button(easeControls,"",function(){
        if(!updating && linked.enabled)changeMotion("link",strengthsLinked?0:1);
    },"Link easing strengths");
    linked.alignment=["right","center"];
    linked.minimumSize=linked.maximumSize=linked.preferredSize=[24,28];
    linked.onDraw=function(){
        var gr=this.graphics,x=this.size.width/2,y=this.size.height/2;
        var color=!this.enabled?[0.4,0.4,0.4,1]:(strengthsLinked?[0.36,0.74,1,1]:[0.75,0.75,0.75,1]);
        var brush=gr.newBrush(gr.BrushType.SOLID_COLOR,color);
        for(var part=0;part<linkShape.length;part++){
            var pts=linkShape[part];
            gr.newPath();gr.moveTo(x+pts[0],y+pts[1]);
            for(var j=2;j<pts.length;j+=2)gr.lineTo(x+pts[j],y+pts[j+1]);
            gr.closePath();gr.fillPath(brush);
        }
    };
    travelUI.line.helpTip="Seconds of travel. Remaining time goes to Hold after.";
    override.helpTip="Enable independent settings for the selected transitions.";
    function bindMotion(widget,op,menu){
        widget[menu?"onChange":"onClick"]=function(){
            if(updating)return;
            var v=menu?widget.selection.index:(widget.value?1:0);
            run(function(){changeMotion(op,v);});
        };
    }
    bindMotion(override,"override",false);bindMotion(behavior,"behavior",true);
    bindMotion(easeMenu,"ease",true);
    // Controls share the same transition model and undo path as timing edits.
    var stageControls={},pathPages=[],effectPages=[];
    function column(parent,stack){
        var g=parent.add("group");
        g.orientation=stack?"stack":"column";
        g.alignChildren=["fill","top"];g.spacing=4;
        return g;
    }
    function param(parent,index,name,lo,hi){
        var ui=numeric(name,index,parent);
        ui.slider.minvalue=lo;
        stageControls[index]={ui:ui,lo:lo,hi:hi};
    }
    function flag(parent,index,text){
        var box=parent.add("checkbox",undefined,text);
        bindMotion(box,index,false);
        stageControls[index]={box:box};
    }
    function menu(parent,index,items){
        var pick=parent.add("dropdownlist",undefined,items);
        bindMotion(pick,index,true);
        stageControls[index]={pick:pick};
        return pick;
    }
    function showChoice(pages,index){
        for(var j=0;j<pages.length;j++)pages[j].visible=j===index;
    }
    var pathPane=column(pane,false);
    var motionFooter=column(motionTab,false);
    motionFooter.alignment=["fill","bottom"];
    motionFooter.spacing=2;
    divider(motionFooter);
    var continuityHelp=motionFooter.add("statictext",undefined,
        "Camera Continuity — Choose how the rig turns. For Clockwise or Counterclockwise, select a world axis.",{multiline:true});
    continuityHelp.preferredSize=[240,56];
    var motionNotes=[
        "Timing — Set holds and travel in seconds. Easing controls acceleration between the two target keys.",
        "Path — Choose Linear for a direct move, Arc or S-Curve for a bend, Orbit for a pivot or Bézier for custom handles."
    ];
    var motionHelp=motionFooter.add("statictext",undefined,motionNotes[0],{multiline:true});
    motionHelp.preferredSize=[240,58];
    function showMotionPane(){
        editor.visible=modePicker.selection.index===0;
        pathPane.visible=modePicker.selection.index===1;
        motionHelp.text=motionNotes[modePicker.selection.index];
    }
    function syncContinuity(r){
        var settings=r?continuitySettings(tr(r,"Orientation").expression):[0,1];
        var busy=updating;updating=true;
        try{
            rotationPath.selection=settings[0];rotationAxis.selection=settings[1];
            rotationAxis.enabled=settings[0]>=2;
            continuityPane.enabled=!!r && list.items.length>0;
            rotationPath.helpTip=[
                "Take the shortest 3D turn while matching the target orientation.",
                "Favor the previous turn direction, even beyond 180°. Cuts restart direction tracking.",
                "Favor positive rotation around the selected world axis. Other axes follow the target.",
                "Favor negative rotation around the selected world axis. Other axes follow the target."
            ][settings[0]];
        }finally{updating=busy;}
    }
    function setContinuity(choice){
        var r=current();
        try{updateContinuity(r,choice);}finally{syncContinuity(r);}
    }
    rotationPath.onChange=rotationAxis.onChange=function(){
        if(updating || !rotationPath.selection || !rotationAxis.selection)return;
        run(function(){setContinuity([rotationPath.selection.index,rotationAxis.selection.index]);});
    };
    modePicker.onChange=showMotionPane;
    syncContinuity(null);showMotionPane();
    menu(pathPane,8,["Linear","Arc","S-Curve","Orbit","Bézier"]);
    var pathStack=column(pathPane,true);
    for(var pi=0;pi<4;pi++)pathPages.push(column(pathStack,false));
    note(pathPages[0],"Straight travel between camera positions. Use Fly Through on Timing to smooth the turn at a waypoint.");
    menu(pathPages[1],9,["Up","Down","Left","Right","Custom angle"]);
    param(pathPages[1],10,"Angle °",0,360);
    menu(pathPages[1],12,["Percent of travel distance","Pixels"]);
    param(pathPages[1],11,"Magnitude",0,10000);
    var pivotMenu=menu(pathPages[2],13,["Destination anchor"]);
    param(pathPages[2],14,"Radius px",0,20000);
    param(pathPages[2],15,"Sweep °",0,1440);
    flag(pathPages[2],16,"Reverse orbit");
    note(pathPages[2],"Radius 0 uses the camera distance. The camera eases into the orbit and returns to the destination framing.");
    for(var axis=0;axis<6;axis++)
        param(pathPages[3],17+axis,(axis<3?"Out ":"In ")+"XYZ".charAt(axis%3)+" px",-10000,10000);

    var effectBar=row(effectsTab);
    var effectPicker=effectBar.add("dropdownlist",undefined,["Anticipation","Overshoot","Automatic banking","Camera Shake","Impact Shake","Camera Roll"]);
    effectPicker.selection=0;
    effectPicker.alignment=["fill","center"];
    var effectBody=column(effectsTab,true);
    var transitionEffects=column(effectBody,false);
    transitionEffects.spacing=2;
    var effectList=transitionEffects.add("listbox",undefined,[],{
        multiselect:true,numberOfColumns:2,columnWidths:[130,126],showHeaders:false
    });
    effectList.helpTip="A Anticipation, O Overshoot, AB Automatic Banking, CS Camera Shake, IS Impact Shake, CR Camera Roll";
    effectList.preferredSize=[240,82];
    var fxOverride=transitionEffects.add("checkbox",undefined,"Override Global Settings");
    fxOverride.helpTip="Enable to edit selected transitions. Uncheck to inherit global settings.";
    function shakePrefix(){
        var index=effectPicker.selection.index;
        if(index===3)return "c";
        return index===4?"h":"";
    }
    fxOverride.onClick=function(){
        if(!updating)run(function(){changeMotion(shakePrefix()?"shakeOverride":"override",fxOverride.value?1:0);});
    };
    // Half-open ranges follow the numeric settings in defaults().
    var effectRanges=[[23,26],[32,39],[39,44],[44,48]];
    var effectNotes=[
        "Anticipation pulls back before the move.\nAmount sets the pullback as a percentage of the move.\nLead sets its duration in seconds, up to 45% of travel time.",
        "Overshoot moves past the destination.\nAmount sets how far. Bounce rate sets how fast (cycles per second). Higher Decay settles faster.\nChoose Position, Rotation or Zoom. Zoom needs an animated lens.",
        "Banking rolls the camera into turns.\nAmount sets roll strength. Limit caps roll in degrees. Smooth averages the turn over more of the path.\nReverse flips the direction of the roll.",
        "Intensity sets movement size. Speed sets vibrations per second. Seed changes the pattern. Smooth softens direction changes. Choose when shake runs and set fade times in seconds.",
        "Strength sets size, Speed sets vibrations per second, Duration sets length and Decay softens the burst. Timing shifts it by frames (− early, + late). Automatic Timing compensates for easing first.",
        "In rolls and settles in the first half. Out uses only the second half. Both rolls once over the full move. Negative Peak flips the tilt. Ease In/Out softens the start, peak and return."
    ];
    var resetEffect=button(effectBar,"Reset",function(){
        var choice=effectPicker.selection;
        changeMotion("resetEffect",choice.index);
        status.text=choice.text+" reset to defaults.";
    },"Disable this effect and restore its factory values for the current selection.");
    var effectStack=column(transitionEffects,true);
    for(var fi=0;fi<effectRanges.length;fi++)effectPages.push(column(effectStack,false));
    effectPicker.onChange=function(){
        displayEffect();
        run(syncMotion);
    };
    showChoice(effectPages,0);
    flag(effectPages[0],23,"Enable anticipation");
    param(effectPages[0],24,"Amount %",0,100);
    param(effectPages[0],25,"Lead sec",0,10);

    function channels(parent,base){
        var line=row(parent);
        flag(line,base,"Position");flag(line,base+1,"Rotation");flag(line,base+2,"Zoom");
    }
    flag(effectPages[1],32,"Enable overshoot");
    param(effectPages[1],33,"Amount %",0,100);
    param(effectPages[1],34,"Bounce rate",0.1,30);
    param(effectPages[1],35,"Decay",0,20);
    channels(effectPages[1],36);
    flag(effectPages[2],39,"Enable automatic banking");
    param(effectPages[2],40,"Amount %",0,100);
    param(effectPages[2],41,"Limit °",0,180);
    param(effectPages[2],42,"Smooth %",0,100);
    flag(effectPages[2],43,"Reverse banking");
    // Widget IDs 44–57 belong to shake. Roll uses motion slots 44–45.
    flag(effectPages[3],58,"Enable Camera Roll");
    param(effectPages[3],59,"Peak °",-180,180);
    var rollModeRow=row(effectPages[3]);
    rollModeRow.add("statictext",undefined,"Apply to").preferredSize.width=82;
    menu(rollModeRow,60,["Both","In","Out"]).alignment=["fill","center"];
    var rollEaseRow=row(effectPages[3]);
    rollEaseRow.add("statictext",undefined,"Easing").preferredSize.width=82;
    menu(rollEaseRow,61,["Ease In/Out","Linear","Ease In","Ease Out"]).alignment=["fill","center"];
    var helpFooter=column(effectsTab,false);
    helpFooter.alignment=["fill","bottom"];
    divider(helpFooter);
    var effectHelp=helpFooter.add("statictext",undefined,effectNotes[0],{multiline:true});
    effectHelp.preferredSize=[240,118];
    // Global shake stays keyframeable on the rig. Each effect has its own override rows.
    var shakeNames=["Camera Shake","Shake Preset","Shake Intensity","Shake Speed","Shake Seed",
        "Shake Smooth","Shake Activity","Shake Fade In","Shake Fade Out",
        "Impact Shake","Impact Strength","Impact Speed","Impact Duration","Impact Decay","Impact Timing","Automatic Timing"];
    var shakeDefaults=[0,0,10,1.5,1,85,0,0.25,0.25,0,25,12,0.30,5,0,0];
    var shakePresets=[[10,1.5,85],[32,3,65],[90,12,20]];
    var shakePages=[column(effectStack,false),column(effectStack,false)];
    var cameraShake=shakePages[0],impactShake=shakePages[1];
    cameraShake.spacing=2;
    flag(cameraShake,44,"Enable Camera Shake");
    menu(cameraShake,45,["Subtle","Handheld","Earthquake"]);
    param(cameraShake,46,"Intensity %",0,100);
    param(cameraShake,47,"Speed",0.1,30);
    param(cameraShake,48,"Seed",0,9999);
    param(cameraShake,49,"Smooth %",0,100);
    menu(cameraShake,50,["Entire Animation","Transitions Only","Holds Only"]);
    param(cameraShake,51,"Fade in (s)",0,10);
    param(cameraShake,52,"Fade out (s)",0,10);
    flag(impactShake,53,"Enable Impact Shake");
    param(impactShake,54,"Strength %",0,100);
    param(impactShake,55,"Speed",0.1,30);
    param(impactShake,56,"Duration (s)",0.01,5);
    param(impactShake,57,"Decay",0,20);
    // IDs 58–61 already belong to Camera Roll.
    param(impactShake,62,"Impact Timing",-30,30);
    stageControls[62].ui.input.helpTip="Frames from impact. Negative starts earlier, positive starts later.";
    flag(impactShake,63,"Automatic Timing");
    function displayEffect(){
        var index=effectPicker.selection.index;
        showChoice(shakePages,index-3);
        showChoice(effectPages,shakePrefix()?-1:(index===5?3:index));
        effectHelp.text=effectNotes[index];
    }
    function shakeValues(r,prefix){
        var values=[],start=prefix==="c"?0:9,end=prefix==="c"?9:shakeNames.length;
        for(var j=start;j<end;j++){
            var name="CM "+shakeNames[j];
            values.push(fx(r).property(name)?prop(r,name).value:shakeDefaults[j]);
        }
        return values;
    }
    function syncShake(r,prefix,first){
        var values=motionData[prefix+motionRows[first].id] || shakeValues(r,prefix);
        for(var j=0;j<values.length;j++){
            var index=(prefix==="c"?0:9)+j;
            var widget=stageControls[index<14?44+index:48+index],val=values[j];
            if(widget.box)widget.box.value=val>0;
            else if(widget.pick)widget.pick.selection=Math.max(0,Math.min(widget.pick.items.length-1,Math.round(val)));
            else widget.ui.set(val,widget.hi,true);
        }
    }
    function changeShake(r,op,x,prefix,indices){
        var edits={},j,start=prefix==="c"?0:9,end=prefix==="c"?9:shakeNames.length;
        if(op==="resetEffect"){
            for(j=start;j<end;j++)edits[j]=shakeDefaults[j];
        }else if(op==="shakeOverride"){
            if(!indices[0])return;
        }else{
            var index=op>=62?op-48:op-44;
            edits[index]=(index===4 || index===14)?Math.round(x):x;
            if(index===1){
                edits[2]=shakePresets[x][0];edits[3]=shakePresets[x][1];edits[5]=shakePresets[x][2];
            }
        }
        var local=!!indices[0],stored=readMotion(r),data={},targetProp=prop(r,TARGET);
        for(var key in stored)if(stored.hasOwnProperty(key))data[key]=stored[key];
        if(local){
            var globalValues=shakeValues(r,prefix);
            for(j=0;j<indices.length;j++){
                var k=indices[j],id=motionRows[k].id;
                if(k>=targetProp.numKeys || intervalID(targetProp.keyTime(k),targetProp.keyTime(k+1))!==id){
                    draw();fail("Timing changed. Select the move again.");
                }
                var rowKey=prefix+id;
                if(op==="shakeOverride" && !x){delete data[rowKey];continue;}
                var values=(stored[rowKey] || globalValues).slice();
                for(var fieldId in edits)if(edits.hasOwnProperty(fieldId))values[Number(fieldId)-start]=edits[fieldId];
                data[rowKey]=values;
            }
        }
        undo("Edit shake",function(){
            stopPreview();
            var count=slots(comp(),r).length;
            for(var i=0;i<shakeNames.length;i++){
                var name="CM "+shakeNames[i];
                if(!fx(r).property(name))control(r,name,i===0 || i===9 || i===15?"Checkbox":"Slider",shakeDefaults[i]);
            }
            if(!local)for(var id in edits)if(edits.hasOwnProperty(id)){
                var p=prop(r,"CM "+shakeNames[id]);
                if(p.numKeys){
                    if(op!=="resetEffect")p.setValueAtTime(comp().time,edits[id]);
                }else if(p.value!==edits[id])p.setValue(edits[id]);
            }
            if(count && (local || tr(r,"Position").expression.indexOf("hasTiming=true;")<0)){
                try{wire(r,count,data);}catch(err){wire(r,count,stored);throw err;}
            }
        });
        motionData=data;
        syncMotion();
    }
    displayEffect();
    effectList.onChange=function(){
        if(updating)return;
        updating=true;
        try{
            var selectedFX=effectList.selection || [];
            transitions.selection=null;
            for(var j=0;j<selectedFX.length;j++){
                var idx=selectedFX[j].index;
                if(idx || selectedFX.length===1)transitions.items[idx].selected=true;
            }
            if(!selectedFX.length)transitions.items[0].selected=true;
        }finally{updating=false;}
        run(syncMotion);
    };
    function effectCodes(index,globalCamera,globalImpact){
        var id=motionRows[index].id,settings=motionData[id],codes=[];
        // Motion overrides copy the whole settings array. Exclude unchanged
        // global effects when only timing or another effect was edited.
        function enabled(group){
            var range=effectRanges[group];
            if(!settings || !settings[range[0]])return false;
            if(!index)return true;
            for(var k=range[0];k<range[1];k++)
                if(settings[k]!==motionData.global[k])return true;
            return false;
        }
        if(enabled(0))codes.push("A");
        if(enabled(1))codes.push("O");
        if(enabled(2))codes.push("AB");
        var camera=index?motionData["c"+id]:globalCamera;
        var impact=index?motionData["h"+id]:globalImpact;
        if(camera && camera[0])codes.push("CS");
        if(impact && impact[0])codes.push("IS");
        if(enabled(3))codes.push("CR");
        return codes.join(", ");
    }
    function syncStageTwo(m,span,first,own,indices){
        var i;
        pathPane.enabled=effectStack.enabled=editor.enabled && m[2]!==1;
        resetEffect.enabled=editor.enabled;
        var prefix=shakePrefix();
        if(prefix){
            own=true;
            for(i=0;i<indices.length;i++)if(!motionData[prefix+motionRows[indices[i]].id])own=false;
            effectStack.enabled=resetEffect.enabled=!first || own;
            syncShake(current(),prefix,first);
        }
        fxOverride.enabled=!!first;fxOverride.value=!!first && own;
        if(effectList.items.length!==transitions.items.length){
            effectList.removeAll();
            for(i=0;i<transitions.items.length;i++)effectList.add("item",transitions.items[i].text);
        }
        var rig=current(),globalCamera=shakeValues(rig,"c"),globalImpact=shakeValues(rig,"h");
        for(i=0;i<transitions.items.length;i++){
            var label=transitions.items[i].text;
            if(prefix && i)label=(motionData[prefix+motionRows[i].id]?"* ":"")+motionRows[i].title;
            var item=effectList.items[i],codes=effectCodes(i,globalCamera,globalImpact);
            if(item.text!==label)item.text=label;
            if(item.subItems[0].text!==codes)item.subItems[0].text=codes;
            item.helpTip=label+(codes?"    "+codes:"");
        }
        var old=effectList.selection || [],same=old.length===indices.length;
        for(i=0;same && i<old.length;i++)same=old[i].index===indices[i];
        if(!same){
            effectList.selection=null;
            for(i=0;i<indices.length;i++)effectList.items[indices[i]].selected=true;
        }
        if(pivotMenu.items.length!==list.items.length+1){
            pivotMenu.removeAll();pivotMenu.add("item","Destination anchor");
            for(i=0;i<list.items.length;i++)pivotMenu.add("item",list.items[i].text);
        }
        for(i=0;i<list.items.length;i++)pivotMenu.items[i+1].text=list.items[i].text;
        showChoice(pathPages,[0,1,1,2,3][m[8]]);
        for(i=8;i<48;i++){
            if(i>=26 && i<32)continue; // Retain old rig values without exposing Inertia.
            var control=stageControls[i>=44?i+14:i];
            if(control.box)control.box.value=!!m[i];
            else if(control.pick)control.pick.selection=m[i]<control.pick.items.length?m[i]:0;
            else control.ui.set(m[i],i===11 && !m[12]?Math.max(200,m[i]):control.hi,
                (i!==10 || m[9]===4) && !(i>=33 && i<=35 && m[2]===2));
        }
        effectPages[1].enabled=m[2]!==2;
        if(m[2]===2 && activePage===effectsTab && effectPicker.selection.index===1)
            status.text="Fly Through skips overshoot to keep moving.";
    }

    function choices(){
        var items=transitions.selection || [],a=[];
        for(var j=0;j<items.length;j++)if(items[j].index>0)a.push(items[j].index);
        return a.length?a:[0];
    }
    function motionList(r,p,a){
        updating=true;
        try{
            var selectedRows=motionRig===r.id?choices():[0];
            motionRig=r.id;motionData=readMotion(r);motionRows=[{id:"global",span:0}];
            transitions.removeAll();
            transitions.add("item","Global Settings");
            function label(v){return a[v-1]?v+" "+a[v-1].name:String(v);}
            for(var k=1;k<p.numKeys;k++){
                var start=p.keyTime(k),end=p.keyTime(k+1),span=end-start;
                var id=intervalID(start,end),title=shortNum(span)+" s   "+label(p.keyValue(k))+" → "+label(p.keyValue(k+1));
                motionRows.push({id:id,span:span,title:title,key:k});
                if(k===1 || span<motionRows[0].span)motionRows[0].span=span;
                transitions.add("item",(motionData[id]?"* ":"")+title);
            }
            for(var i=0;i<selectedRows.length;i++)if(selectedRows[i]<motionRows.length)
                transitions.items[selectedRows[i]].selected=true;
            if(!transitions.selection || !transitions.selection.length)transitions.items[0].selected=true;
        }finally{updating=false;}
        syncMotion();
    }
    function windowFor(m,span){
        var room=Math.max(0,span-comp().frameDuration);
        var left=Math.min(m[0],room),right=Math.min(m[1],room-left);
        if(m[7]>=0)right=Math.min(room-left,Math.max(right,span-left-m[7]));
        return [left,span-left-right,right,room];
    }
    function syncMotion(){
        if(updating || !motionRows.length)return;
        updating=true;
        try{
            var indices=choices(),first=indices[0],ref=motionRows[first],own=true;
            for(var i=0;i<indices.length;i++){
                var entry=motionRows[indices[i]];
                if(entry.span<ref.span)ref=entry;
                if(!motionData[entry.id])own=false;
            }
            var m=motionData[ref.id] || motionData.global,span=ref.span,w=windowFor(m,span);
            override.enabled=!!first;override.value=!!first && own;
            editor.enabled=span>0 && (!first || own);
            behavior.selection=m[2];
            syncStageTwo(m,span,first,own,indices);
            spanLabel.text=span?((indices.length>1 || !first && motionRows.length>2)?"Shortest: ":"Total: ")+shortNum(span)+" s":"Set two Target keys";
            var moving=m[2]===0 && span>0;
            beforeUI.set(m[2]===1?span:w[0],span,moving);
            travelUI.set(m[2]===1?0:w[1],span,moving);
            afterUI.set(m[2]===1?0:w[2],span,moving);
            easeMenu.selection=m[3];easeMenu.enabled=m[2]!==1;
            var editable=m[2]!==1 && (m[3]===2 || m[3]===3 || m[3]===4 || m[3]===6);
            outUI.set(m[4],100,editable && m[3]!==2);
            inUI.set(m[5],100,editable && m[3]!==3);
            strengthsLinked=!!m[6];linked.enabled=editable && m[3]!==2 && m[3]!==3;
            linked.helpTip=linked.enabled?(strengthsLinked?"Unlink easing strengths":"Link easing strengths"):"Choose Ease In/Out or Custom to link strengths.";
            if(activePage===motionTab && win.visible)linked.notify("onDraw");
            var graphKey=ref.key || 1;
            if(!first)for(var k=1;k<motionRows.length;k++)if(motionRows[k].span===span){graphKey=k;break;}
            graph={m:m,w:w,span:span,k:graphKey};
            if(activePage===motionTab && win.visible)curve.notify("onDraw");
        }finally{updating=false;}
    }
    function changeMotion(op,x){
        var r=current(),p=prop(r,TARGET),indices=choices(),first=indices[0],i;
        if(!motionRows.length || motionRig!==r.id)fail("Refresh the transition list.");
        var source=motionData[motionRows[first].id] || motionData.global;
        if(typeof op==="number" && stageControls[op].ui){
            var spec=stageControls[op];
            x=Math.max(spec.lo,Math.min(spec.hi,x));
        }
        if(op==="shakeOverride" || (typeof op==="number" && ((op>=44 && op<=57) || op===62 || op===63)) || (op==="resetEffect" && (x===3 || x===4))){
            var prefix=shakePrefix();
            if(op==="resetEffect")prefix=x===3?"c":"h";
            if(typeof op==="number")prefix=op<53?"c":"h";
            changeShake(r,op,x,prefix,indices);return;
        }
        if(op==="copy"){clipboard=source.slice();status.text="Motion settings copied.";return;}
        if(op==="paste" && !clipboard)fail("Copy motion settings first.");
        if(p.numKeys<2 && op!=="reset")fail("Set at least two Target keyframes.");
        if(motionRows.length!==Math.max(1,p.numKeys)) {draw();fail("Keys changed. Check the updated list.");}
        var stored=readMotion(r),data={global:stored.global},oldText=packMotion(stored)[0];
        for(i=1;i<motionRows.length;i++){
            var id=motionRows[i].id;
            if(intervalID(p.keyTime(i),p.keyTime(i+1))!==id){draw();fail("Timing changed. Select the move again.");}
            if(stored[id])data[id]=stored[id];
        }
        if(op==="all")data={global:source.slice()};
        for(var fid in stored)if(stored.hasOwnProperty(fid) && /^f[0-9]+_/.test(fid))data[fid]=stored[fid];
        // Motion edits must not discard independent shake choices.
        for(i=1;i<motionRows.length;i++){
            var interval=motionRows[i].id;
            if(stored["c"+interval])data["c"+interval]=stored["c"+interval];
            if(stored["h"+interval])data["h"+interval]=stored["h"+interval];
        }
        if(op!=="all")for(i=0;i<indices.length;i++){
            var e=motionRows[indices[i]],key=e.id;
            if(op==="reset" || (op==="override" && !x)){
                if(key==="global")data.global=defaults();else delete data[key];
                continue;
            }
            var m=(data[key] || data.global).slice(),w=windowFor(m,e.span);
            if(op==="resetEffect"){
                var range=effectRanges[x===5?3:x],factory=defaults();
                for(var f=range[0];f<range[1];f++)m[f]=factory[f];
            }
            if(op==="paste")m=clipboard.slice();
            if(typeof op==="number")m[op>=58?op-14:op]=x;
            if(op==="behavior")m[2]=x;
            if(op==="ease")m[3]=x;
            if(op==="link"){m[6]=x;if(x)m[5]=m[4];}
            if(op==="in" || op==="out"){
                var amount=Math.max(0,Math.min(100,x));
                if(m[6] || op==="in")m[5]=amount;
                if(m[6] || op==="out")m[4]=amount;
            }
            if(op==="before" || op==="after" || op==="travel"){
                var amountSec=Math.max(0,Math.min(w[3],op==="travel"?e.span-x:x));
                m[7]=-1;
                if(op==="before"){m[0]=amountSec;m[1]=Math.min(w[2],w[3]-m[0]);}
                if(op==="after"){m[1]=amountSec;m[0]=Math.min(w[0],w[3]-m[1]);}
                if(op==="travel"){m[0]=Math.min(w[0],amountSec);m[1]=0;m[7]=e.span-amountSec;}
            }
            data[key]=m;
        }
        for(i=1;i<motionRows.length;i++){
            var test=data[motionRows[i].id] || data.global;
            if(test[2]!==2)continue;
            var times=windowFor(test,motionRows[i].span);
            var following=i+1<motionRows.length?(data[motionRows[i+1].id] || data.global):null;
            if(times[0]+times[2]>0.000001 || (following && (following[0]>0 || following[2]===1))){
                syncMotion();fail("Fly Through needs zero holds and a moving departure. Check transition "+i+".");
            }
        }
        // Replacing the generated expression removes the previous roll without
        // clearing user keyframes. Also upgrade older rigs on a menu reselect.
        var rollMenuEdit=op===60 || op===61;
        if(oldText!==packMotion(data)[0] || (rollMenuEdit &&
           tr(r,"Orientation").expression.indexOf("var rollStart=")<0)){
            var count=list.items.length;
            if(!count)fail("Add targets before editing motion.");
            undo("Edit motion",function(){
                stopPreview();
                try{wire(r,count,data);}catch(err){wire(r,count,stored);syncMotion();throw err;}
            });
        }
        motionData=data;
        for(i=1;i<motionRows.length;i++){
            var rowInfo=motionRows[i];
            transitions.items[i].text=(data[rowInfo.id]?"* ":"")+rowInfo.title;
        }
        syncMotion();
    }
    transitions.onChange=function(){
        if(updating)return;
        var sel=transitions.selection || [];
        if(sel.length>1 && transitions.items[0].selected)transitions.items[0].selected=false;
        run(syncMotion);
    };
    transitions.onDoubleClick=function(){run(function(){
        var k=choices()[0],p=prop(current(),TARGET);
        if(k && k<p.numKeys)comp().time=p.keyTime(k);
    });};
    curve.helpTip="Transition progress over time. Flat portions show holds.";
    curve.onDraw=function(){
        var gr=this.graphics,w=this.size.width-12,h=this.size.height-12;
        if(!graph || !graph.span || w<=0 || h<=0)return;
        var m=graph.m,span=graph.span,timing=graph.w,k=graph.k,p,a,b,start;
        if(m[3]===1){
            try{
                p=prop(current(),TARGET);
                a=p.keyValue(k);b=p.keyValue(k+1);start=p.keyTime(k);
            }catch(err){return;}
        }
        gr.newPath();
        for(var i=0;i<=4;i++){
            gr.moveTo(6+w*i/4,6);gr.lineTo(6+w*i/4,6+h);
            gr.moveTo(6,6+h*i/4);gr.lineTo(6+w,6+h*i/4);
        }
        gr.strokePath(gr.newPen(gr.PenType.SOLID_COLOR,[0.31,0.31,0.31,1],1));
        gr.newPath();
        for(i=0;i<=64;i++){
            var u=Math.max(0,Math.min(1,(span*i/64-timing[0])/timing[1]));
            var y=m[2]===1?0:graphEase(u,m);
            if(m[2]!==1 && p && a!==b)y=(p.valueAtTime(start+span*u,false)-a)/(b-a);
            var py=6+h*(1-Math.min(1,Math.max(0,y)));
            if(i===0)gr.moveTo(6,py);else gr.lineTo(6+w*i/64,py);
        }
        if(m[2]===1)gr.lineTo(6+w,6);
        gr.strokePath(gr.newPen(gr.PenType.SOLID_COLOR,[0.35,0.72,1,1],2));
    };

    note(presetsTab,"Planned for 0.7.1\nFactory presets and reset controls.");

    var status=win.add("statictext",undefined,"",{multiline:true});
    status.preferredSize=[270,42];
    win.minimumSize=[300,739];

    function current() {
        var c=comp(),id=rigs.selection?ids[rigs.selection.index]:null;
        var r=id && app.project.layerByID(id);
        if(c.id!==compId || !r || r.containingComp.id!==c.id || !rigLayer(r))
            fail("Refresh the list or create a rig first.");
        if(r.locked)fail("Unlock the controller first.");
        checkEngine();
        return r;
    }
    function refresh(preferred) {
        stopPreview();
        var id=preferred || (rigs.selection?ids[rigs.selection.index]:0);
        rigs.onChange=null;
        motionRows=[];graph=null;updating=true;effectList.removeAll();updating=false;rigs.removeAll();ids=[];list.removeAll();transitions.removeAll();distance.text="";clearShots();
        var c=comp(),pick=0;
        compId=c.id;
        for(var i=1;i<=c.numLayers;i++){
            var l=c.layer(i);
            if(!rigLayer(l))continue;
            // A saved preview or an Undo can outlive its scheduled cleanup.
            var previewEffect=fx(l).property(PREVIEW);
            if(previewEffect && !l.locked){
                var previewProp=previewEffect.property(1);
                if(previewProp.expression.indexOf("// CameraMaster temporary preview")===0)
                    previewProp.expression="";
            }
            if(l.id===id)pick=ids.length;
            ids.push(l.id);
            rigs.add("item",l.name);
        }
        if(ids.length)rigs.selection=pick;
        rigs.onChange=function(){run(function(){stopPreview();updateContinuity(current());draw();showSettings(ownedCamera(comp(),current()));});};
        motionTab.enabled=effectsTab.enabled=ids.length>0;
        if(ids.length){updateContinuity(current());draw();}else {syncDistance();status.text="Create a rig, then add selected 3D layers.";}
    }
    function draw(){
        var r=current(),a=slots(comp(),r),missing=[],pv=prop(r,PREVIEW).value;
        list.removeAll();
        for(var i=0;i<a.length;i++){
            var valid=eligible(a[i]);
            list.add("item",slotLabel(r,i+1,a[i]));
            if(!valid)missing.push(i+1);
        }
        var p=prop(r,TARGET);
        syncContinuity(r);
        motionList(r,p,a);
        lastTime=null;
        keyStatus(true);
        distance.text=String(Math.round(prop(r,DIST).value*1000)/1000);
        syncDistance();
        status.text=(pv?"Preview active. Move the playhead to resume. ":"")+
            (missing.length?"Check targets "+missing.join(", "):a.length+" targets");
    }
    function lensMM(){
        return lenses.selection.text==="Custom" ? number(mm) : parseFloat(lenses.selection.text);
    }
    function showSettings(cam){
        nodes.selection=cam.autoOrient===AutoOrientType.CAMERA_OR_POINT_OF_INTEREST?1:0;
        var focal=cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value*36/cam.containingComp.width;
        var index=0;
        while(index<lenses.items.length-1 && Math.abs(parseFloat(lenses.items[index].text)-focal)>0.0001)index++;
        lenses.selection=index;
        mm.arrows.enabled=mm.enabled=index===lenses.items.length-1;
        mm.text=String(Math.round(focal*100000)/100000);
    }
    function updateCamera(){
        var c=comp(), selected=c.selectedLayers, cam=null;
        for(var i=0;i<selected.length;i++){
            if(!(selected[i] instanceof CameraLayer))continue;
            if(cam)fail("Select just one camera to update.");
            cam=selected[i];
        }
        if(!cam){refresh();return;}
        var zoom=cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom");
        var desired=c.width*lensMM()/36;
        var two=nodes.selection.index===1;
        var changeType=two!==(cam.autoOrient===AutoOrientType.CAMERA_OR_POINT_OF_INTEREST);
        var changeZoom=Math.abs(zoom.value-desired)>Math.max(0.001,desired*0.000001);
        var driven=changeZoom && zoom.expressionEnabled;
        var applyZoom=changeZoom && !driven;
        if(changeType || applyZoom){
            if(cam.locked)fail("Unlock the selected camera first.");
            undo("Update Camera",function(){
                if(applyZoom){
                    if(zoom.numKeys)zoom.setValueAtTime(c.time,desired);
                    else zoom.setValue(desired);
                }
                if(changeType)cam.autoOrient=two?AutoOrientType.CAMERA_OR_POINT_OF_INTEREST:AutoOrientType.NO_AUTO_ORIENT;
            });
        }
        // Keep the camera layer and its parent, effects, point of interest and transforms.
        var parent=cam.parent;
        refresh(parent && rigLayer(parent)?parent.id:undefined);
        if(driven)status.text=(changeType?"Node type updated. ":"")+"Zoom is expression-driven. Lens unchanged.";
        else status.text=(changeType || applyZoom?"Updated ":"No changes to ")+cam.name+".";
    }
    function create(copy){
        var c=comp(),s=c.selectedLayers,r;
        checkEngine();
        if(copy && (s.length!==1 || !(s[0] instanceof CameraLayer)))fail("Select one camera to copy.");
        undo("Create rig",function(){r=makeRig(c,copy?s[0]:null,nodes.selection.index===1,copy?0:lensMM());});
        refresh(r.id);
        if(copy)showSettings(ownedCamera(c,r));
        selectPage(targetsTab);
    }
    function selected(){
        var s=list.selection || [],a=[];
        for(var i=0;i<s.length;i++)a.push(s[i].index);
        return a.sort(function(a,b){return a-b;});
    }
    function edit(op){
        var c=comp(),r=current(),a=slots(c,r),idx=selected(),s=c.selectedLayers,i,added=[];
        var order=[];
        for(i=1;i<=a.length;i++)order.push(i);
        if(a.length!==list.items.length)fail("Refresh the target list first.");
        if(op==="all"){
            for(i=1;i<=c.numLayers;i++){
                var layer=c.layer(i);
                if(!layer.locked && eligible(layer))added.push(layer);
            }
            if(!added.length)fail("No unlocked 3D targets in this composition.");
            a=a.concat(added);
        }else if(op==="add" || op==="replace"){
            for(i=0;i<s.length;i++)if(eligible(s[i]))added.push(s[i]);
            if(!added.length)fail("Select eligible 3D layers in the timeline.");
            if(op==="add")a=a.concat(added);
            else {
                if(idx.length!==1 || added.length!==1)fail("Choose one slot and one 3D layer.");
                a[idx[0]]=added[0];
            }
        }else if(op==="clear"){
            if(!confirm("Clear all target assignments? Source layers will stay intact."))return;
            a=[];order=[];
        }else if(op==="reverse"){a.reverse();order.reverse();}
        else if(op==="remove"){
            if(!idx.length)fail("Select targets to remove.");
            for(i=idx.length-1;i>=0;i--){a.splice(idx[i],1);order.splice(idx[i],1);}
        }else{
            if(idx.length!==1)fail("Select one target to move.");
            var dest;
            if(op==="top")dest=0;
            else if(op==="bottom")dest=a.length-1;
            else if(op==="up")dest=idx[0]-1;
            else if(op==="down")dest=idx[0]+1;
            else fail("Unknown reorder operation.");
            if(dest===idx[0] || dest<0 || dest>=a.length)return;
            var moved=a.splice(idx[0],1);
            a.splice(dest,0,moved[0]);
            var sourceSlot=order.splice(idx[0],1);order.splice(dest,0,sourceSlot[0]);
        }
        if(prop(r,TARGET).numKeys && op!=="add" && op!=="all" && op!=="clear" &&
            !confirm("Existing keys keep their slot numbers. Change target assignments?"))return;
        undo("Edit targets",function(){
            writeSlots(c,r,a,op==="add" || op==="all" || op==="replace"?null:order);
            if(op==="all"){
                for(i=0;i<s.length;i++)s[i].selected=false;
                for(i=0;i<added.length;i++)added[i].selected=true;
            }
        });
        draw();
        if(dest!==undefined)chooseSlot(dest+1);
        keyStatus(true);syncDistance();
    }
    function selectLayer(){
        var c=comp(),a=slots(c,current()),idx=selected(),s=c.selectedLayers;
        if(idx.length!==1 || !a[idx[0]])fail("Choose one valid target.");
        for(var i=0;i<s.length;i++)s[i].selected=false;
        a[idx[0]].selected=true;
    }
    function chooseSlot(v){
        syncingShots=true;
        try{
            list.selection=null;
            if(list.items[v-1])list.items[v-1].selected=true;
        }finally{syncingShots=false;}
    }
    function goShot(k){
        var c=comp(),p=prop(current(),TARGET);
        if(k<1 || k>p.numKeys)return;
        stopPreview();
        c.time=p.keyTime(k);
        lastTime=null;keyStatus(true);
        status.text="Shot "+k+" of "+p.numKeys;
    }
    function step(delta){
        var c=comp(),p=prop(current(),TARGET),n=p.numKeys;
        if(!n)return;
        var i=p.nearestKeyIndex(c.time);
        if(delta===Infinity)i=n;
        else if(delta===-Infinity)i=1;
        else if((p.keyTime(i)-c.time)*delta<=0.000001)i+=delta;
        goShot(Math.min(n,Math.max(1,i)));
    }
    // A frame guard lets scrubbing resume immediately, even while AE is
    // busy and cannot run scheduled scripts. Only poll during a preview.
    var previewState=null;
    function stopPreview(){
        var state=previewState;
        if(!state)return;
        previewState=null;
        app.cancelTask(state.task);
        delete $.global[state.name];
        if(!isValid(state.r))return;
        var pv=prop(state.r,PREVIEW);
        if(pv.expression===state.code){
            pv.setValue(0);
            pv.expression="";
        }
    }
    function tickPreview(){
        var state=previewState;
        if(!state)return;
        try {
            if(isValid(state.r) && app.project.activeItem===state.c &&
               Math.abs(state.c.time-state.time)<0.000001 &&
               prop(state.r,PREVIEW).expression===state.code)return;
            stopPreview();
            if(isValid(state.r) && rigs.selection && ids[rigs.selection.index]===state.r.id){
                syncDistance();
                status.text="Preview ended.";
            }
        }catch(err){stopPreview();}
    }
    function previewAt(r,v,isDraft){
        var c=r.containingComp, pv=prop(r,PREVIEW);
        var slot=v;if(isDraft)v+=list.items.length;
        var name="cmPreviewTick_"+r.id+"_"+new Date().getTime();
        var code="// CameraMaster temporary preview\nMath.abs(time-("+c.time+"))<0.000001 ? "+v+" : 0;";
        pv.setValue(0);
        $.global[name]=tickPreview;
        try{
            var task=app.scheduleTask("if ($.global."+name+") $.global."+name+"();",100,true);
            previewState={slot:slot,r:r,c:c,time:c.time,code:code,name:name,task:task};
            pv.expression=code;
            if(pv.expressionError)fail(pv.expressionError);
        }catch(err){
            delete $.global[name];
            stopPreview();
            throw err;
        }
    }
    // A nearby key must never be removed just because it is the closest one.
    function keyAt(p,t){
        if(!p.numKeys)return 0;
        var k=p.nearestKeyIndex(t);
        return Math.abs(p.keyTime(k)-t)<0.000001?k:0;
    }
    function matchesKey(p,k,v){
        return k && Math.abs(p.keyValue(k)-v)<0.000001;
    }
    function deleteKey(){
        var r=current(),p=prop(r,TARGET),k=keyAt(p,comp().time);
        if(!k)fail("Move the playhead to a shot first.");
        undo("Delete shot",function(){stopPreview();removeShot(r,p.keyValue(k),comp().time);p.removeKey(k);});
        draw();
    }
    function clearShots(){
        syncingShots=true;
        try{shots.removeAll();}finally{syncingShots=false;}
        lastSignature="";lastTime=null;counter.text="0 / 0";
        addButton.enabled=updateButton.enabled=deleteButton.enabled=nav.enabled=false;
    }
    function keyStatus(force,keepSelection){
        if(syncingShots)return;
        if(!rigs.selection){clearShots();return;}
        var c=comp(),r=current(),p=prop(r,TARGET),k=keyAt(p,c.time),n=p.numKeys;
        var signature=String(r.id),i;
        for(i=1;i<=n;i++)signature+="|"+p.keyTime(i)+":"+p.keyValue(i);
        var changed=signature!==lastSignature,moved=lastTime!==c.time;
        if(!force && !changed && !moved)return;
        if(moved && previewState && previewState.time!==c.time)stopPreview();
        if(!keepSelection && (moved || changed) && k && !previewState)chooseSlot(p.keyValue(k));
        syncingShots=true;
        try{
            if(force || changed){
                shots.removeAll();
                var a=slots(c,r);
                for(i=1;i<=n;i++){
                    var v=p.keyValue(i),t=p.keyTime(i),layer=a[v-1],sp=shotProperty(r,v);
                    var j=sp?keyAt(sp,t):0,d=0;
                    if(j)d=sp.keyValue(j);
                    else if(fx(r).property(LOCAL+v))d=prop(r,LOCAL+v).value;
                    var label=d>0?shortNum(d)+" px":"Global";
                    var stamp=timeToCurrentFormat(t+c.displayStartTime,c.frameRate,false);
                    var item=shots.add("item",stamp);
                    item.subItems[0].text=layer?layer.name:"[missing]";
                    item.subItems[1].text=label;
                    item.helpTip=stamp+"   "+item.subItems[0].text+"   "+label;
                }
            }
            shots.selection=k?shots.items[k-1]:null;
        }finally{syncingShots=false;}
        counter.text=(k || "–")+" / "+n;
        nav.enabled=n>0;
        var one=selected().length===1;
        addButton.enabled=one && !k;updateButton.enabled=one && !!k;deleteButton.enabled=!!k;
        if(moved || changed){
            if(moved && !previewState)status.text=k?"Shot "+k+" of "+n:"Select a target to preview a new shot.";
            distance.text=shortNum(prop(r,DIST).value);
            syncDistance();
        }
        lastTime=c.time;lastSignature=signature;
    }
    // Poll only while Targets is visible. Refresh the list when timeline keys move.
    var watchName="cmWatchKeys_"+new Date().getTime(),watchTask=null;
    function endWatch(){
        if(watchTask!==null)app.cancelTask(watchTask);
        watchTask=null;
        delete $.global[watchName];
    }
    function watchKeys(){
        endWatch();
        if(activePage!==targetsTab)return;
        keyStatus(true);
        $.global[watchName]=function(){
            try{if(win.visible && activePage===targetsTab)keyStatus(false);}
            catch(err){clearShots();}
        };
        watchTask=app.scheduleTask("if($.global."+watchName+") $.global."+watchName+"();",200,true);
    };
    function saveShot(update){
        var c=comp(),r=current(),p=prop(r,TARGET),t=c.time,k=keyAt(p,t),idx=selected();
        if(!!k!==update)fail(k?"Use Update Shot here.":"Move to an existing shot to update it.");
        if(idx.length!==1 || !eligible(slots(c,r)[idx[0]]))fail("Select one valid target.");
        var v=idx[0]+1,prior=k?p.keyValue(k):0,draft=draftFor(r,v);
        undo(update?"Update shot":"Add shot",function(){
            stopPreview();
            setShot(r,v,t,draft);
            if(prior && prior!==v)removeShot(r,prior,t);
            p=prop(r,TARGET);
            if(k)p.setValueAtKey(k,v);
            else{
                p.setValueAtTime(t,v);
                p.setInterpolationTypeAtKey(keyAt(p,t),KeyframeInterpolationType.LINEAR);
            }
        });
        draw();
        status.text=update?"Shot updated.":"Shot added.";
    }
    shots.onChange=function(){
        if(syncingShots || !shots.selection)return;
        var k=shots.selection.index+1;
        run(function(){goShot(k);});
    };
    function selectTarget(preview){
        if(syncingShots || activePage!==targetsTab)return;
        run(function(){
            var idx=selected(),r=current(),c=comp(),slot=idx[0]+1;
            // Preserve unsaved framing when double-clicking the same target.
            if(idx.length===1 && previewState && previewState.r.id===r.id &&
               previewState.slot===slot && previewState.time===c.time &&
               prop(r,PREVIEW).value>0)return;
            stopPreview();
            keyStatus(true,true);syncDistance();
            if(idx.length!==1)return;
            if(!eligible(slots(c,r)[slot-1]))fail("Replace the missing target.");
            if(!preview){status.text="Target selected. Double-click to preview.";return;}
            previewAt(r,slot,false);
            var cam=ownedCamera(c,r);
            if(!c.activeCamera || c.activeCamera.id!==cam.id)
                status.text="Preview moved "+cam.name+". This camera is not active at the playhead.";
            else status.text="Previewing "+list.items[slot-1].text+". Move the playhead to resume.";
        });
    }
    shots.onDoubleClick=shots.onChange;
    list.onChange=function(){selectTarget(false);};
    list.onDoubleClick=function(){selectTarget(true);};
    win.onClose=function(){clearDragTask();distanceDrag=null;endWatch();stopPreview();return true;};
    win.onResize=win.onResizing=function(){this.layout.resize();};
    run(function(){refresh();});
    win.layout.layout(true);
    selectPage(rigTab);
    if(win instanceof Window){win.center();win.show();}
})(this);

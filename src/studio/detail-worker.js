// Local, non-generative matting. The worker sees only a source tile and a
// soft mask. No coordinates, photographs or learned features are persisted.
const bound01=n=>Math.max(0,Math.min(1,n));
function ramp(a,b,x){const t=bound01((x-a)/(b-a));return t*t*(3-2*t)}
function colourField(rgba,seed,w,h){
  // Gather samples on an 8 px lattice. A second, robust pass keeps fine
  // missed strands out of the background estimate. The two radii are
  // strictly smaller than the context on every side of an output tile.
  const cols=Math.ceil(w/8)+1,rows=Math.ceil(h/8)+1;
  const values=new Float32Array(cols*rows*9);
  for(let gy=0;gy<rows;gy++)for(let gx=0;gx<cols;gx++){
    const x=gx*8,y=gy*8,at=(gy*cols+gx)*9;
    let br=0,bg=0,bb=0,bn=0,b2=0,fr=0,fg=0,fb=0,fn=0;
    let cutoff=25;
    for(let pass=0;pass<3;pass++){
      const rad=pass?48:24;
      if(pass===2)cutoff=76;
      br=bg=bb=bn=b2=fr=fg=fb=fn=0;
      for(let v=Math.max(0,y-rad);v<=Math.min(h-1,y+rad);v+=3){
        for(let u=Math.max(0,x-rad),i=v*w+u;u<=Math.min(w-1,x+rad);u+=3,i+=3){
          const j=i*4;if(rgba[j+3]<230)continue;
          const a=seed[i],r=rgba[j],g=rgba[j+1],b=rgba[j+2];
          if(a<cutoff){br+=r;bg+=g;bb+=b;b2+=r*r+g*g+b*b;bn++}
          if(a>225){fr+=r;fg+=g;fb+=b;fn++}
        }
      }
      if(bn>=20&&(fn>=12||pass))break;
    }
    if(!bn)continue;
    br/=bn;bg/=bn;bb/=bn;
    const spread=Math.sqrt(Math.max(0,b2/bn-br*br-bg*bg-bb*bb));
    const limit=Math.max(14,Math.min(spread*1.65,24))**2;
    let nr=0,ng=0,nb=0,nn=0,ss=0,total=0;
    for(let v=Math.max(0,y-32);v<=Math.min(h-1,y+32);v+=2){
      for(let u=Math.max(0,x-32),i=v*w+u;u<=Math.min(w-1,x+32);u+=2,i+=2){
        const j=i*4;if(seed[i]>=cutoff||rgba[j+3]<230)continue;
        total++;
        const r=rgba[j],g=rgba[j+1],b=rgba[j+2];
        if((r-br)**2+(g-bg)**2+(b-bb)**2>limit)continue;
        nr+=r;ng+=g;nb+=b;nn++;ss+=r*r+g*g+b*b;
      }
    }
    let noise=spread;
    if(nn>=9){
      br=nr/nn;bg=ng/nn;bb=nb/nn;
      noise=Math.sqrt(Math.max(0,ss/nn-br*br-bg*bg-bb*bb));
    }
    if(nn<total*.68)noise=Math.max(noise,spread*.72);
    const trust=ramp(2,20,bn);
    values[at]=br*trust;values[at+1]=bg*trust;values[at+2]=bb*trust;
    values[at+3]=Math.max(2,noise)*trust;
    if(fn){
      const fw=trust*ramp(0,12,fn);
      values[at+4]=fr/fn*fw;values[at+5]=fg/fn*fw;values[at+6]=fb/fn*fw;values[at+7]=fw;
    }
    values[at+8]=trust;
  }
  return {cols,values};
}
function estimateDetail({rgba,seed,w,h,style,proposal,automatic,neural}){
  if(w>512||h>512||w*h!==seed.length||rgba.length!==w*h*4||proposal&&proposal.length!==seed.length||
    neural&&neural.length!==2*seed.length)throw Error('局部数据尺寸异常');
  const field=colourField(rgba,seed,w,h),grid=field.values,stride=field.cols*9;
  const soft=style==='soft',hard=style==='hard';
  // A target opacity and a colour target each have their own confidence.
  // Amounts, selection falloff and protected pixels are applied separately.
  const out=new Uint8ClampedArray(w*h*6),v=new Float32Array(9);
  for(let y=0;y<h;y++)for(let x=0,i=y*w;x<w;x++,i++){
    const j=i*4,k=i*6;
    if(!rgba[j+3])continue;
    const fx=(x%8)/8,fy=(y%8)/8,base=((y>>3)*field.cols+(x>>3))*9;
    for(let ch=0;ch<9;ch++){
      const n=base+ch,m=n+stride;
      v[ch]=(grid[n]*(1-fx)+grid[n+9]*fx)*(1-fy)+(grid[m]*(1-fx)+grid[m+9]*fx)*fy;
    }
    const support=v[8],hasF=v[7],alpha=seed[i]/255;
    if(support<.005){
      if(proposal){out[k]=proposal[i];out[k+1]=255}
      else if(neural&&alpha>.01&&alpha<.99){
        out[k]=neural[i];
        out[k+1]=180*(1-ramp(.14,.37,neural[i+w*h]/255));
      }
      continue;
    }
    const br=v[0]/support,bg=v[1]/support,bb=v[2]/support,noise=v[3]/support;
    const r=rgba[j]-br,g=rgba[j+1]-bg,b=rgba[j+2]-bb;
    const fr=hasF?v[4]/hasF-br:0,fg=hasF?v[5]/hasF-bg:0,fb=hasF?v[6]/hasF-bb:0;
    const contrast=Math.sqrt(fr*fr+fg*fg+fb*fb),delta=Math.sqrt(r*r+g*g+b*b);
    const flat=1-ramp(6,14,noise);
    const trust=ramp(10+2.6*noise,33+4*noise,contrast)*Math.min(1,hasF/support);
    const along=bound01((fr*r+fg*g+fb*b)/(1+contrast*contrast));
    const cleanSignal=ramp((soft?1.45:2.1)*noise+2,3.8*noise+5,delta);
    let value=along,weight=trust,trail=0;
    if(flat>.01){
      // A missed narrow feather may be far from any confident foreground
      // seed. Estimate its local contrast against a stable background.
      let peak=delta;
      if((delta>noise*1.3||alpha>.008)&&(!trust||!soft)){
        let peak2=delta*delta;
        for(let yy=Math.max(0,y-5);yy<=Math.min(h-1,y+5);yy+=2){
          for(let xx=Math.max(0,x-5);xx<=Math.min(w-1,x+5);xx+=2){
            const q=(yy*w+xx)*4;
            if(rgba[q+3])peak2=Math.max(peak2,(rgba[q]-br)**2+(rgba[q+1]-bg)**2+(rgba[q+2]-bb)**2);
          }
        }
        peak=Math.sqrt(peak2);
      }
      const strand=bound01((delta-noise*.72)/Math.max(38,peak-noise*.72));
      const evidence=ramp(18+noise*2,58+noise*2,peak);
      const local=soft?along:Math.max(along,strand*(.94-.3*trust));
      value+=(local*cleanSignal-value)*flat;
      weight=Math.max(weight,flat*evidence*(soft?.35:1));
      if(!soft){
        if(alpha<.55)weight=Math.max(weight,flat*(1-cleanSignal)*(1-ramp(.2,.55,alpha)));
        if(alpha>.65)value=Math.max(value,alpha*cleanSignal*ramp(.65,.92,alpha)*ramp(10,36,delta));
        if(alpha>.88&&delta>36&&contrast>48)value=Math.max(value,alpha);
      }else if(trust>.1&&alpha>.9&&delta>contrast*.62)value=Math.max(value,alpha);
    }
    if(hard)value=ramp(.22,.78,value);
    weight*=support;
    if(automatic){
      // Conservative automatic mode. Uncertain textures, camouflage and
      // opaque interior detail should be left to an explicit local selection.
      const reliability=1-ramp(6,14,noise);
      weight*=reliability;
      if(alpha>.55&&value<.95&&delta>36&&reliability>.4){
        // A colour variation surrounded by solid subject pixels is often
        // a light feather pattern, not a hole in the subject.
        let min=delta*delta;
        for(let yy=Math.max(0,y-3);yy<=Math.min(h-1,y+3);yy+=3){
          for(let xx=Math.max(0,x-3);xx<=Math.min(w-1,x+3);xx+=3){
            const q=(yy*w+xx)*4;
            min=Math.min(min,(rgba[q]-br)**2+(rgba[q+1]-bg)**2+(rgba[q+2]-bb)**2);
          }
        }
        value=Math.max(value,ramp(.55,.8,alpha)*ramp(22,56,Math.sqrt(min)));
      }
      // Specular legs, bars and coloured beaks often differ from the
      // local mean plumage. Strong evidence against the background should
      // not be erased just because it falls off that single colour line.
      const distinct=ramp(2+noise*1.6,7+noise*2.9,delta);
      value=Math.max(value,alpha*distinct*ramp(.28,.50,alpha));
      if(alpha>.97&&delta>noise*3+9)value=Math.max(value,alpha);
      if(alpha<.03&&delta<noise*3+6)value=Math.min(value,alpha);
      // On a broad, smooth transition, the colour line is a better signal
      // than the local peak of a thin strand. Require agreement with both
      // the original opacity and the local colours before relaxing the edge.
      if(trust>.1&&alpha<.95&&noise<12&&contrast>55){
        const away=Math.sqrt(Math.max(0,delta*delta-along*along*contrast*contrast));
        const matched=trust*(1-ramp(6,12,noise))*(1-ramp(5+2*noise,19+3*noise,away))*(1-ramp(.17,.37,Math.abs(along-alpha)));
        let peak=0;
        for(let dy=-2;dy<=2;dy+=2)for(let dx=-2;dx<=2;dx+=2){
          const q=((y+dy)*w+x+dx)*4;
          if(x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h&&rgba[q+3]){
            peak=Math.max(peak,(rgba[q]-rgba[j])**2+(rgba[q+1]-rgba[j+1])**2+(rgba[q+2]-rgba[j+2])**2);
          }
        }
        const diffuse=1-ramp(.18,.44,Math.sqrt(peak)/contrast);
        trail=matched*diffuse;
        value+=(along-value)*trail;
        weight=Math.max(weight,support*trail);
      }
      if(weight<.02&&!neural)continue;
    }
    if(neural){
      // On a flat sky the colour solver can follow an isolated flight
      // feather far from the core. On textured backgrounds prefer the
      // learned local estimate, damped by its predicted absolute error.
      const prediction=neural[i]/255,uncertainty=neural[w*h+i]/255;
      const reliable=1-ramp(.11,.38,uncertainty);
      const texture=ramp(5,15,noise);
      const anchored=ramp(0,.15,Math.min(alpha,1-alpha));
      const uniform=1-ramp(7,15,noise);
      const separated=ramp(34,80,Math.max(contrast,delta));
      const keepFlat=uniform*separated;
      let strength=(.88+.11*anchored)*(.30+.70*reliable)*(1-keepFlat);
      if(automatic){
        // Colour projections on broad, clean motion trails are more
        // trustworthy than a network trained mainly on in-focus strands.
        strength*=1-trail;
        // A flat area between neighbouring shafts can resemble a fine
        // strand in a small learned patch. Respect a confident background
        // match instead of filling the space between the two feathers.
        if(prediction>value&&value<.15&&flat>.2){
          const clear=1-ramp(2+1.6*noise,7+2.9*noise,delta);
          strength*=1-flat*clear*ramp(.3,.85,weight);
        }
        if(alpha<.03&&weight>.9&&noise<6)strength*=1-ramp(12,39,delta);
        if(alpha<.012)strength*=1-.76*texture;
        if(alpha>.97)strength*=.5*(1-.5*texture);
        if(alpha<.02&&prediction<.08||alpha>.98&&prediction>.92)strength=0;
      }
      if(alpha<.05&&noise<9&&delta>42&&value>prediction&&weight>.8)strength=0;
      if(automatic&&value>prediction&&alpha<.64&&flat>.2){
        // A flat sky with a clean contrast peak is strong evidence for
        // a real shaft, even if the learned mask drops its narrow tip.
        const signal=ramp(2+2*noise,7+4*noise,delta);
        const strand=ramp(.15,.55,value)*ramp(.3,.85,weight);
        strength*=1-signal*strand*flat;
      }
      const classical=weight*(1-strength);
      weight=classical+strength;
      if(weight<.015)continue;
      value=(value*classical+prediction*strength)/weight;
    }
    if(proposal){
      const learned=proposal[i]/255;
      value=learned+(value-learned)*weight*flat*(soft?.16:.52);
      weight=1;
    }
    const opacity=alpha+(value-alpha)*weight;
    out[k]=value*255;out[k+1]=weight*255;
    if(opacity>.008&&opacity<.996){
      // Bounded inverse compositing removes spill only where the new
      // foreground remains translucent. Never replace opaque plumage.
      const factor=Math.min(3,(1-opacity)/Math.max(.15,opacity),132/Math.max(1,delta));
      out[k+2]=rgba[j]+r*factor;out[k+3]=rgba[j+1]+g*factor;out[k+4]=rgba[j+2]+b*factor;
      out[k+5]=255*support*Math.max(trust,flat*ramp(10,48,delta))*(1-ramp(.94,.996,opacity))*(automatic?weight:1);
    }
    if(automatic&&Math.abs(opacity-alpha)<.008&&out[k+5]<5)out[k+1]=out[k+5]=0;
  }
  return out;
}
self.onmessage=({data})=>{
  try{const bytes=estimateDetail(data);self.postMessage({bytes},[bytes.buffer])}
  catch(e){self.postMessage({error:e.message})}
};

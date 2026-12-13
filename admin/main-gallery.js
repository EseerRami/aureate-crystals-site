(function () {
  const field = 'mainPhotoSelection';
  const asArray = value => value?.toJS?.() || value || [];
  const widget = createClass({
    getInitialState(){return {busy:false,error:''}},
    photos(){
      const draft=this.props.value;
      if(draft!=null)return asArray(draft);
      const data=this.props.entry.get('data');
      return [...new Set([data.get('image'),...asArray(data.get('photos'))].filter(Boolean))];
    },
    isValid(){return !this.state.busy},
    async upload(event){
      const files=Array.from(event.target.files);event.target.value='';
      const current=this.photos();
      if(current.length+files.length>10){this.setState({error:'Choose up to 10 main listing photos total.'});return}
      this.setState({busy:true,error:''});
      try{
        const user=window.netlifyIdentity.currentUser();
        if(!user)throw Error('Sign in again to upload photos.');
        const token=await user.jwt(), added=[];
        for(const file of files){
          if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4000000)throw Error('Choose JPEG, PNG or WebP photos under 4 MB each.');
          const r=await fetch('/.netlify/functions/product-editor',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':file.type},body:file});
          const data=await r.json();if(!r.ok)throw Error(data.error||'Photo upload failed.');
          added.push(data.url);
        }
        this.props.onChange([...current,...added]);
      }catch(e){this.setState({error:e.message})}finally{this.setState({busy:false})}
    },
    render(){
      const images=this.photos();
      return h('div',{className:this.props.classNameWrapper},
        h('p',null,'Main listing photos ('+images.length+'/10). The first photo is the cover.'),
        h('div',{style:{display:'flex',flexWrap:'wrap',gap:8}},images.map((src,i)=>h('button',{key:i,type:'button',disabled:this.state.busy,onClick:()=>this.props.onChange(images.filter((_,j)=>i!==j))},h('img',{src,alt:'',style:{width:52,height:52,objectFit:'contain',display:'block'}}),'Remove '+(i+1)))),
        h('button',{type:'button',disabled:this.state.busy||!images.length,onClick:()=>{if(confirm('Remove all main listing photos from this edit?'))this.props.onChange([])}},'Remove all photos'),
        h('label',{style:{display:'block',marginTop:10}},'Add main listing photos',h('input',{type:'file',accept:'image/jpeg,image/png,image/webp',multiple:true,onChange:this.upload,disabled:this.state.busy||images.length>=10})),
        h('p',{role:'status'},this.state.busy?'Uploading photos…':this.state.error));
    }
  });
  CMS.registerWidget('main-gallery',widget);
  CMS.registerEventListener({name:'preSave',handler:({entry})=>{
    const data=entry.get('data');
    if(data.get(field)==null)return data;
    const urls=asArray(data.get(field));
    return data.delete(field).set('image',urls[0]||'').set('photos',data.get(field).slice(1));
  }});
})();

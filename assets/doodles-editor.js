(function () {
  'use strict';
  function panel(api) {
    var h=api.h, field=api.field, V=api.V, mark=api.mark;
    V.doodles=Array.isArray(V.doodles)?V.doodles:[];
    var root=h('section',{class:'panel doodles-admin'});
    function localValue(v){if(!v)return '';var d=new Date(v);if(isNaN(d))return '';var z=function(n){return String(n).padStart(2,'0');};return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes());}
    function isoValue(v){if(!v)return '';var d=new Date(v);return isNaN(d)?'':d.toISOString();}
    function input(obj,key,label,hint,type){
      var el=h('input',{type:type||'text',value:type==='datetime-local'?localValue(obj[key]):(obj[key]||''),oninput:function(){obj[key]=type==='datetime-local'?isoValue(el.value):el.value;mark();}});
      return field(label,el,hint||'');
    }
    function textarea(obj,key,label,hint,rows){
      var el=h('textarea',{rows:rows||5,oninput:function(){obj[key]=el.value;mark();}});
      el.value=obj[key]||'';return field(label,el,hint||'');
    }
    function colour(obj,key,label){
      var el=h('input',{type:'color',value:/^#[0-9a-fA-F]{6}$/.test(obj[key]||'')?obj[key]:'#17104a',oninput:function(){obj[key]=el.value;mark();}});
      return field(label,el,'Solid colour only; no gradients.');
    }
    function render(){
      root.replaceChildren();
      root.appendChild(h('h3',{text:'SparkNews Doodles'}));
      root.appendChild(h('p',{class:'hint',text:'Create a special editorial feature, design its site-wide banner, preview it, and publish it. Drafts stay private. The banner appears only during its publication window.'}));
      root.appendChild(h('button',{class:'btn',type:'button',text:'Create a Doodle',onclick:function(){
        V.doodles.push({id:'doodle-'+Date.now(),slug:'new-doodle',title:'New Doodle',summary:'',content:'<p>Write your Doodle feature here.</p>',status:'draft',banner_kicker:'SPARKNEWS DOODLE',banner_title:'New Doodle',banner_text:'',banner_button:'Explore',banner_bg:'#17104a',banner_fg:'#ffffff',banner_image:''});
        mark();render();
      }}));
      if(!V.doodles.length)root.appendChild(h('p',{class:'hint',text:'No Doodles yet. Create one to get started.'}));
      V.doodles.forEach(function(d,index){
        var box=h('details',{class:'doodle-editor-item'});box.open=index===0;
        var summary=h('summary',{text:(d.title||'Untitled Doodle')+' · '+(d.status==='published'?'Published':'Draft')});
        box.appendChild(summary);
        var status=h('select',{onchange:function(){d.status=status.value;mark();summary.textContent=(d.title||'Untitled Doodle')+' · '+(d.status==='published'?'Published':'Draft');}});
        [['draft','Draft'],['published','Published']].forEach(function(o){status.appendChild(h('option',{value:o[0],text:o[1]}));});
        status.value=d.status||'draft';
        box.appendChild(field('Publication status',status,'Publishing makes this public after the next website rebuild.'));
        box.appendChild(input(d,'title','Doodle title'));
        box.appendChild(input(d,'slug','URL slug','Public URL: /doodles/your-slug/'));
        box.appendChild(input(d,'summary','Short description'));
        box.appendChild(input(d,'start','Publish from','Leave empty to publish immediately.','datetime-local'));
        box.appendChild(input(d,'end','Unpublish after','Leave empty to keep it live until you unpublish.','datetime-local'));
        box.appendChild(h('h4',{text:'Doodle page'}));
        box.appendChild(textarea(d,'content','Feature content','Use HTML headings, paragraphs, links, lists and quotes.',10));
        box.appendChild(h('h4',{text:'Designed banner'}));
        box.appendChild(input(d,'banner_kicker','Small label'));
        box.appendChild(input(d,'banner_title','Banner headline'));
        box.appendChild(input(d,'banner_text','Banner supporting text'));
        box.appendChild(input(d,'banner_button','Link label'));
        box.appendChild(input(d,'banner_image','Banner image URL','Optional HTTPS image URL. A wide image works best.'));
        box.appendChild(colour(d,'banner_bg','Banner background'));
        box.appendChild(colour(d,'banner_fg','Banner text colour'));
        var preview=h('div',{class:'doodle-preview'});
        preview.style.background=d.banner_bg||'#17104a';preview.style.color=d.banner_fg||'#ffffff';
        if(d.banner_image){var img=h('img',{src:d.banner_image,alt:'Banner preview'});preview.appendChild(img);}
        preview.appendChild(h('small',{text:d.banner_kicker||'SPARKNEWS DOODLE'}));
        preview.appendChild(h('strong',{text:d.banner_title||d.title||'Your Doodle'}));
        preview.appendChild(h('span',{text:d.banner_text||d.summary||'Your banner supporting text'}));
        box.appendChild(field('Banner preview',preview,'This is the visual style visitors will see across SparkNews.'));
        box.appendChild(h('button',{class:'btn danger',type:'button',text:'Delete Doodle',onclick:function(){
          if(!window.confirm('Delete this Doodle?'))return;
          V.doodles.splice(index,1);mark();render();
        }}));
        root.appendChild(box);
      });
    }
    render();return root;
  }
  window.SparkDoodles={panel:panel};
})();

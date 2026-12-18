(function () {
  'use strict';
  function h(tag, attrs) {
    var el=document.createElement(tag); attrs=attrs||{};
    Object.keys(attrs).forEach(function(k){var v=attrs[k];if(v==null||v===false)return;if(k==='text')el.textContent=v;else if(k==='class')el.className=v;else if(k.slice(0,2)==='on')el.addEventListener(k.slice(2),v);else el.setAttribute(k,v===true?'':v);});
    for(var i=2;i<arguments.length;i++){var c=arguments[i];if(c==null)continue;if(Array.isArray(c))c.forEach(function(x){if(x)el.appendChild(x);});else el.appendChild(typeof c==='string'?document.createTextNode(c):c);}
    return el;
  }
  function field(label,control,hint){return h('label',{class:'field'},h('span',{text:label}),control,hint?h('small',{text:hint}):null);}
  function deepMerge(a,b){var o=Object.assign({},a||{});Object.keys(b||{}).forEach(function(k){if(b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k]))o[k]=deepMerge(o[k],b[k]);else o[k]=b[k];});return o;}
  function localValue(v){if(!v)return '';var d=new Date(v);if(isNaN(d))return '';var z=function(n){return String(n).padStart(2,'0');};return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes());}
  function isoValue(v){if(!v)return '';var d=new Date(v);return isNaN(d)?'':d.toISOString();}
  var starter = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<style>\n*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#100d35;color:#fff;font:16px/1.5 system-ui,sans-serif}.game{width:min(92%,560px);padding:36px 24px;text-align:center;border:1px solid #ffffff30;border-radius:28px;background:#ffffff0d;box-shadow:0 24px 80px #0005}.orb{font-size:76px;line-height:1.2;filter:drop-shadow(0 0 24px #ffd65a)}h1{font-size:clamp(28px,6vw,48px);line-height:1.02;letter-spacing:-.05em;margin:12px 0}p{color:#d8d5f5}.score{font-size:14px;letter-spacing:.14em;text-transform:uppercase;color:#b8b2e8}.play{border:0;border-radius:999px;background:#ffe06b;color:#21164d;padding:15px 25px;font-weight:850;font-size:16px;cursor:pointer;box-shadow:0 8px 0 #b88d32;transition:transform .15s}.play:active{transform:translateY(4px);box-shadow:0 4px 0 #b88d32}.hint{font-size:13px;margin-top:22px}\n</style>\n</head>\n<body>\n<main class="game"><div class="orb" aria-hidden="true">✦</div><p class="score">SPARK CATCHER · SCORE <b id="score">0</b></p><h1>Catch the spark.</h1><p>Every tap catches a little more light. How many can you collect?</p><button class="play" id="catch" type="button">Catch a spark ✦</button><p class="hint">A tiny game made for curious minds.</p></main>\n<script>var score=0;document.getElementById("catch").addEventListener("click",function(){score++;document.getElementById("score").textContent=score;this.textContent=score%5===0?"Brilliant! Keep going ✦":"Catch another ✦";});<\/script>\n</body>\n</html>';
  function mount(ctx){
    return ctx.sb.from('site_settings').select('data').eq('id',1).maybeSingle().then(function(r){
      if(r.error)throw r.error;
      var V=deepMerge(ctx.cfg.site||{},r.data&&r.data.data||{});V.doodles=Array.isArray(V.doodles)?V.doodles:[];
      var root=h('div',{class:'dash settings doodle-studio'}),selected=null,dirty=false;
      var list=h('section',{class:'panel doodle-list'}),form=h('section',{class:'panel doodle-form'});
      var dirtyTag=h('span',{class:'dirty'});
      function mark(){dirty=true;dirtyTag.textContent='Unsaved changes';if(ctx.mark)ctx.mark();}
      function save(){if(V.doodles.some(function(d){return !d.title||!String(d.title).trim()||!d.slug;})){ctx.toast('Every Doodle needs a title and URL slug.',true);return Promise.resolve(false);}var seen={};for(var n=0;n<V.doodles.length;n++){var key=V.doodles[n].slug;if(seen[key]){ctx.toast('Each Doodle needs a unique slug.',true);return Promise.resolve(false);}seen[key]=1;}saveBtn.disabled=true;return ctx.sb.rpc('settings_save',{p_data:V}).then(function(x){saveBtn.disabled=false;if(x.error)throw x.error;dirty=false;dirtyTag.textContent='';if(ctx.clearDirty)ctx.clearDirty();ctx.toast('Doodles saved. Press “Update website” to publish.');return true;}).catch(function(e){saveBtn.disabled=false;ctx.toast(ctx.errText(e),true);return false;});}
      var updateBanner=function(){};
      function input(obj,key,label,hint,type){var el=h('input',{type:type||'text',value:type==='datetime-local'?localValue(obj[key]):(obj[key]||''),oninput:function(){obj[key]=type==='datetime-local'?isoValue(el.value):el.value;mark();updateBanner();}});return field(label,el,hint||'');}
      function area(obj,key,label,hint,rows){var el=h('textarea',{rows:rows||3,oninput:function(){obj[key]=el.value;mark();updateBanner();}});el.value=obj[key]||'';return field(label,el,hint||'');}
      function colour(obj,key,label){var el=h('input',{type:'color',value:/^#[0-9a-f]{6}$/i.test(obj[key]||'')?obj[key]:'#17104a',oninput:function(){obj[key]=el.value;mark();drawPreview();updateBanner();}});return field(label,el,'Solid colour only.');}
      function newDoodle(){return {id:'doodle-'+Date.now(),slug:'new-doodle',title:'New Doodle',summary:'A little moment of wonder.',html:starter,status:'draft',banner_kicker:'A SPARKNEWS DOODLE',banner_title:'A little moment of wonder',banner_text:'A tiny interactive experience awaits.',banner_button:'Play now',banner_bg:'#17104a',banner_fg:'#ffffff',banner_image:'',banner_html:''};}
      var previewFrame=h('iframe',{class:'doodle-code-preview',title:'Interactive Doodle preview',sandbox:'allow-scripts'});
      function drawPreview(){if(!selected)return;previewFrame.srcdoc=selected.html||'<p style="font:16px system-ui;padding:24px">Your HTML preview will appear here.</p>';}
      function drawList(){
        list.replaceChildren(h('div',{class:'doodle-list-head'},h('div',{},h('h3',{text:'Your Doodles'}),h('p',{class:'hint',text:'Each Doodle is a small interactive popup—not a separate article page.'})),h('button',{class:'btn primary',type:'button',text:'+ New Doodle',onclick:function(){selected=newDoodle();V.doodles.unshift(selected);mark();drawList();drawForm();}})));
        if(!V.doodles.length)list.appendChild(h('p',{class:'hint',text:'No Doodles yet. Create your first interactive feature.'}));
        V.doodles.forEach(function(d,i){var b=h('button',{class:'item'+(selected===d?' on':''),type:'button',onclick:function(){selected=d;drawList();drawForm();}},h('b',{text:d.title||'Untitled Doodle'}),h('span',{},h('i',{class:'badge '+(d.status==='published'?'published':'draft'),text:d.status==='published'?'Published':'Draft'}),(d.slug||'no-slug')+' · '+(d.html?'HTML experience':'No HTML yet')));list.appendChild(b);});
      }
      function drawForm(){
        form.replaceChildren(h('h3',{text:selected?'Doodle studio':'Choose a Doodle'}));
        if(!selected){form.appendChild(h('p',{class:'hint',text:'Create or select a Doodle to edit its popup, game and banner.'}));return;}
        var status=h('select',{onchange:function(){selected.status=status.value;mark();drawList();}},h('option',{value:'draft',text:'Draft'}),h('option',{value:'published',text:'Published'}));status.value=selected.status||'draft';
        var slugInput=h('input',{value:selected.slug||'',oninput:function(){selected.slug=slugInput.value.toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'');mark();}});
        form.appendChild(h('div',{class:'doodle-editor-top'},field('Status',status,'Published Doodles appear after you save and update the website.'),field('Internal ID / slug',slugInput)));
        form.appendChild(input(selected,'title','Doodle name'));
        form.appendChild(input(selected,'summary','Short description'));
        form.appendChild(h('div',{class:'row2'},input(selected,'start','Show from','Optional scheduled start.','datetime-local'),input(selected,'end','Hide after','Optional end date.','datetime-local')));
        form.appendChild(h('h4',{text:'The Doodle experience'}));
        form.appendChild(h('p',{class:'hint',text:'Write a complete HTML experience below. CSS and JavaScript are supported (up to 100,000 characters). It runs inside a sandboxed popup, so it cannot access the SparkNews page or its data. You can build games, puzzles, animations and interactive experiments.'}));
        var code=h('textarea',{class:'code doodle-html-editor',rows:22,spellcheck:'false',maxlength:'100000',oninput:function(){selected.html=code.value;mark();}});
        code.value=selected.html||starter;
        var codeTools=h('div',{class:'btnrow'},h('button',{class:'btn',type:'button',text:'Reset to sample game',onclick:function(){if(!confirm('Replace the current HTML with the sample game?'))return;code.value=starter;selected.html=starter;mark();drawPreview();}}),h('button',{class:'btn',type:'button',text:'Refresh preview',onclick:drawPreview}));
        form.appendChild(codeTools);form.appendChild(code);
        form.appendChild(h('div',{class:'doodle-preview-wrap'},h('div',{class:'doodle-preview-title'},h('h4',{text:'Live preview'}),h('span',{class:'hint',text:'Sandboxed preview'})),previewFrame));
        form.appendChild(h('h4',{text:'Popup banner design'}));
        form.appendChild(input(selected,'banner_kicker','Eyebrow / label'));
        form.appendChild(input(selected,'banner_title','Banner headline'));
        form.appendChild(input(selected,'banner_text','Supporting text'));
        form.appendChild(input(selected,'banner_button','Button label'));
        form.appendChild(input(selected,'banner_image','Fallback image URL','Used only when no HTML banner is supplied. HTTPS SVG, PNG, JPG, WebP or GIF.'));
        form.appendChild(area(selected,'banner_html','HTML banner','Optional full HTML/CSS/JavaScript banner. It appears directly on the page; use parent.postMessage({type:\'sparknews-open-doodle\'},\'*\') on a button to open the popup.',12));
        form.appendChild(h('div',{class:'row2'},colour(selected,'banner_bg','Banner background'),colour(selected,'banner_fg','Banner text')));
        var banner=h('div',{class:'doodle-preview-banner'});var bannerFrame=h('iframe',{class:'doodle-banner-preview-frame',title:'HTML banner preview',sandbox:'allow-scripts'});
        function bannerDraw(){banner.replaceChildren();if(selected.banner_html){bannerFrame.srcdoc=selected.banner_html;banner.appendChild(bannerFrame);}else{banner.style.background=selected.banner_bg||'#17104a';banner.style.color=selected.banner_fg||'#fff';if(selected.banner_image)banner.appendChild(h('img',{src:selected.banner_image,alt:''}));banner.appendChild(h('small',{text:selected.banner_kicker||'DOODLE'}));banner.appendChild(h('strong',{text:selected.banner_title||selected.title}));banner.appendChild(h('span',{text:selected.banner_text||''}));}}
        updateBanner=bannerDraw;bannerDraw();form.appendChild(field('Banner preview',banner,'This is the actual on-page banner. Its HTML can include its own live interactions.'));
        form.appendChild(h('div',{class:'btnrow'},h('button',{class:'btn primary',type:'button',text:'Save Doodles',onclick:save}),h('button',{class:'btn danger',type:'button',text:'Delete Doodle',onclick:function(){if(!confirm('Delete this Doodle?'))return;V.doodles=V.doodles.filter(function(x){return x!==selected;});selected=null;mark();drawList();drawForm();}}),dirtyTag));
        drawPreview();
      }
      var saveBtn={disabled:false}; // the form uses the same guarded save routine
      root.appendChild(h('div',{class:'dashhead'},h('h2',{text:'Doodle studio'}),h('span',{class:'sp'}),h('a',{class:'btn',href:'../index.html',target:'_blank',text:'View website'})));
      root.appendChild(h('p',{class:'hint',text:'Create a Google-Doodle-style moment for SparkNews: a beautiful banner that opens a self-contained game or interactive experience in a popup.'}));
      root.appendChild(h('div',{class:'doodle-studio-grid'},list,form));drawList();drawForm();return root;
    });
  }
  window.SparkDoodles={mount:mount};
})();
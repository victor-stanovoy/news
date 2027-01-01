/* SparkNews temporary pages and announcements workspaces. */
(function () {
  'use strict';
  function h(tag, attrs) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'text') el.textContent = v;
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k.slice(0,2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i=2;i<arguments.length;i++) {
      var c=arguments[i]; if (c == null) continue;
      if (Array.isArray(c)) c.forEach(function(x){ if(x)el.appendChild(x); });
      else el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }
  function field(label, input, hint) {
    return h('label',{class:'field'},h('span',{text:label}),input,hint?h('small',{text:hint}):null);
  }
  function slugify(s) {
    return String(s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g,'').trim().replace(/[\s-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70) || 'page';
  }
  function localDate(v) {
    if(!v)return ''; var d=new Date(v); if(isNaN(d))return '';
    var z=function(n){return String(n).padStart(2,'0');};
    return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes());
  }
  function iso(v) { if(!v)return ''; var d=new Date(v); return isNaN(d)?'':d.toISOString(); }
  function deepMerge(a,b) {
    var out=Object.assign({},a||{});
    Object.keys(b||{}).forEach(function(k){ if(b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k]))out[k]=deepMerge(out[k],b[k]);else out[k]=b[k]; });
    return out;
  }
  function load(ctx) {
    return ctx.sb.from('site_settings').select('data').eq('id',1).maybeSingle().then(function(r){
      if(r.error)throw r.error;
      var V=deepMerge(ctx.cfg.site||{},r.data&&r.data.data||{});
      V.announcements=Array.isArray(V.announcements)?V.announcements:[];
      V.custom_pages=Array.isArray(V.custom_pages)?V.custom_pages:[];
      return V;
    });
  }
  function save(ctx,V,button) {
    button.disabled=true;
    return ctx.sb.rpc('settings_save',{p_data:V}).then(function(r){
      button.disabled=false;
      if(r.error)throw r.error;
      ctx.toast('Saved. Press “Update website” to publish the changes.');if(ctx.clearDirty)ctx.clearDirty();return true;
    }).catch(function(e){button.disabled=false;ctx.toast(ctx.errText(e),true);return false;});
  }
  function toolbar() {
    return [['bold','italic','underline','strike'],[{header:1},{header:2},{header:3}],['blockquote','code-block'],[{list:'ordered'},{list:'bullet'}],['link'],['clean']];
  }
  /* saved article HTML is cleaned before it goes into the editing box, so a story can never run code in a colleague's session */
  function safeHtml(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    doc.querySelectorAll('script,style,object,embed,form,meta,link,base,template,noscript,svg,math').forEach(function (n) { n.remove(); });
    doc.body.querySelectorAll('*').forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (at) {
        var k = at.name.toLowerCase(), v = at.value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
        if (k.slice(0, 2) === 'on' || k === 'srcdoc' || (/^(href|src|action|formaction|xlink:href|data)$/.test(k) && /^(javascript|vbscript|data):/.test(v) && !(k === 'src' && n.tagName === 'IMG' && /^data:image\//.test(v)))) n.removeAttribute(at.name);
      });
      if (n.tagName === 'IFRAME' && !/^https:\/\//i.test(n.getAttribute('src') || '')) n.remove();
    });
    return doc.body.innerHTML;
  }
  function editor(el, value) {
    if (!window.Quill) throw new Error('The rich-text editor did not load. Reload the editor.');
    var q=new Quill(el,{theme:'snow',modules:{toolbar:toolbar()}});
    q.root.innerHTML=safeHtml(value);
    return q;
  }
  function pages(ctx) {
    return load(ctx).then(function(V){
      var selected=null, quill=null, dirty=false;
      var root=h('div',{class:'dash settings'});
      var list=h('div',{class:'panel'}), form=h('div',{class:'panel'});
      var title=h('h2',{text:'Pages'}), hint=h('p',{class:'hint',text:'Create standalone pages for instructions, extra information, notices, resources or any other purpose. Published pages are available at /pages/your-page/.'});
      var status=h('span',{class:'dirty'});
      function mark(){dirty=true;status.textContent='Unsaved changes';if(ctx.mark)ctx.mark();}
      function pageUrl(p){return (ctx.cfg.site&&ctx.cfg.site.base_url||'https://www.sparknews.cc').replace(/\/$/,'')+'/pages/'+p.slug+'/';}
      function drawList(){
        list.replaceChildren(h('h3',{text:'All pages'}),h('p',{class:'hint',text:'Drafts are private. Pages past their end date are automatically omitted from the public build and remain here for reference.'}));
        V.custom_pages.forEach(function(p){
          var exp=p.end&&Date.parse(p.end)<Date.now();
          list.appendChild(h('button',{class:'item'+(selected===p?' on':''),type:'button',onclick:function(){if(dirty&&!confirm('Discard unsaved page changes?'))return;selected=p;dirty=false;drawList();drawForm();}},
            h('b',{text:p.title||'(untitled)'}),h('span',{},h('i',{class:'badge '+(exp?'draft':p.status||'draft'),text:exp?'expired':p.status||'draft'}),(p.slug||'')+' · '+(p.end?'Ends '+new Date(p.end).toLocaleDateString():'No end date'))));
        });
        if(!V.custom_pages.length)list.appendChild(h('p',{class:'hint',text:'No pages created yet.'}));
        list.appendChild(h('div',{class:'btnrow'},h('button',{class:'btn',type:'button',text:'New page',onclick:function(){
          if(dirty&&!confirm('Discard unsaved page changes?'))return;
          selected={id:Math.random().toString(36).slice(2,12),title:'',slug:'',summary:'',content:'',status:'draft',start:'',end:''};
          V.custom_pages.push(selected);dirty=false;drawList();drawForm();
        }})));
      }
      function drawForm(){
        form.replaceChildren(h('h3',{text:selected?'Edit page':'Select a page'}));
        if(!selected){form.appendChild(h('p',{class:'hint',text:'Choose a page or create a new one.'}));return;}
        var titleInput=h('input',{type:'text',maxlength:'120',value:selected.title||'',placeholder:'Page title',oninput:function(){selected.title=titleInput.value;if(!selected.slug||selected.slug===slugify(selected._oldTitle||'')){selected.slug=slugify(titleInput.value);slug.value=selected.slug;}selected._oldTitle=titleInput.value;mark();}});
        var slug=h('input',{type:'text',maxlength:'70',value:selected.slug||'',oninput:function(){selected.slug=slugify(slug.value);slug.value=selected.slug;mark();}});
        var summary=h('textarea',{rows:2,maxlength:'300',placeholder:'Short description for search and sharing',oninput:function(){selected.summary=summary.value;mark();}});summary.value=selected.summary||'';
        var st=h('input',{type:'datetime-local',value:localDate(selected.start),onchange:function(){selected.start=iso(st.value);mark();}});
        var en=h('input',{type:'datetime-local',value:localDate(selected.end),onchange:function(){selected.end=iso(en.value);mark();}});
        var pub=h('select',{onchange:function(){selected.status=pub.value;mark();}},h('option',{value:'draft',text:'Draft'}),h('option',{value:'published',text:'Published'}));pub.value=selected.status||'draft';
        var content=h('div',{class:'page-quill'}); 
        form.appendChild(field('Title',titleInput));form.appendChild(field('URL slug',slug,'Lowercase letters, numbers and hyphens.'));form.appendChild(field('Description',summary));
        form.appendChild(h('div',{class:'row2'},field('Publish from (optional)',st),field('Expiry date (optional)',en)));
        form.appendChild(field('Status',pub));
        form.appendChild(h('h4',{text:'Page content'}));form.appendChild(content);
        try{quill=editor(content,selected.content||'');}catch(e){form.appendChild(h('p',{class:'msg err',text:e.message}));}
        if(quill)quill.on('text-change',function(){selected.content=quill.root.innerHTML;mark();});
        if(selected.slug)form.appendChild(h('p',{class:'hint',text:'Page address: '+pageUrl(selected)}));
        var actions=h('div',{class:'btnrow'});
        var saveBtn=h('button',{class:'btn primary',type:'button',text:'Save page',onclick:function(){
          if(!selected.title.trim()||!selected.slug){ctx.toast('Enter a title and URL slug.',true);return;}
          if(V.custom_pages.some(function(p){return p!==selected&&p.slug===selected.slug;})){ctx.toast('That URL slug is already in use.',true);return;}
          if(quill)selected.content=quill.root.innerHTML;
          delete selected._oldTitle; save(ctx,V,saveBtn).then(function(ok){if(ok){dirty=false;status.textContent='';drawList();}});
        }});
        actions.appendChild(saveBtn);
        if(selected.status==='published'&&selected.slug)actions.appendChild(h('a',{class:'btn',href:pageUrl(selected),target:'_blank',text:'Open page'}));
        actions.appendChild(h('button',{class:'btn danger',type:'button',text:'Delete page',onclick:function(){
          if(!confirm('Delete this page? Announcements linked to its URL will no longer have a destination.'))return;
          V.custom_pages=V.custom_pages.filter(function(p){return p!==selected;});selected=null;dirty=true;save(ctx,V,saveBtn).then(function(ok){if(ok){dirty=false;drawList();drawForm();}});
        }}));
        form.appendChild(actions);form.appendChild(status);
      }
      root.appendChild(h('h2',{text:'Pages'}));root.appendChild(hint);
      var columns=h('div',{class:'settings-grid'});columns.appendChild(list);columns.appendChild(form);root.appendChild(columns);
      drawList();drawForm();return root;
    });
  }
  function announcements(ctx) {
    return load(ctx).then(function(V){
      var root=h('div',{class:'dash settings'}),list=h('div',{class:'annlist'}),dirty=h('span',{class:'dirty'});
      function mark(){dirty.textContent='Unsaved changes';if(ctx.mark)ctx.mark();}
      function draw(){
        list.replaceChildren();
        V.announcements.forEach(function(a,i){
          var msg=h('input',{type:'text',maxlength:'300',value:a.text||'',placeholder:'Announcement message',oninput:function(){a.text=msg.value;mark();}});
          var style=h('select',{onchange:function(){a.style=style.value;mark();}},[['info','Information'],['good','Good news'],['warn','Warning'],['urgent','Urgent']].map(function(x){return h('option',{value:x[0],text:x[1]});}));style.value=a.style||'info';
          var mode=h('select',{onchange:function(){a.mode=mode.value;mark();}},[['bar','Bar above header'],['popup','Pop-up']].map(function(x){return h('option',{value:x[0],text:x[1]});}));mode.value=a.mode||'bar';
          var where=h('select',{onchange:function(){a.where=where.value;mark();}},[['all','Every page'],['home','Homepage only']].map(function(x){return h('option',{value:x[0],text:x[1]});}));where.value=a.where||'all';
          var page=h('select',{onchange:function(){a.link=page.value;mark();}},h('option',{value:'',text:'No linked page'}),V.custom_pages.filter(function(p){var now=Date.now();return p.status==='published'&&(!p.start||Date.parse(p.start)<=now)&&(!p.end||Date.parse(p.end)>now);}).map(function(p){return h('option',{value:'/pages/'+p.slug+'/',text:p.title+' (/pages/'+p.slug+'/)' });}));
          page.value=(a.link||'').indexOf('/pages/')===0?a.link:'';
          var link=h('input',{type:'text',maxlength:'300',value:a.link||'',placeholder:'External URL or relative link',oninput:function(){a.link=link.value;page.value='';mark();}});
          var label=h('input',{type:'text',maxlength:'40',value:a.link_label||'Read more',placeholder:'Read more',oninput:function(){a.link_label=label.value;mark();}});
          var st=h('input',{type:'datetime-local',value:localDate(a.start),onchange:function(){a.start=iso(st.value);mark();}});
          var en=h('input',{type:'datetime-local',value:localDate(a.end),onchange:function(){a.end=iso(en.value);mark();}});
          var enabled=h('input',{type:'checkbox',checked:a.enabled!==false,onchange:function(){a.enabled=enabled.checked;mark();}});
          var dismiss=h('input',{type:'checkbox',checked:a.dismissible!==false,onchange:function(){a.dismissible=dismiss.checked;mark();}});
          list.appendChild(h('section',{class:'panel annitem'},field('Message',msg),h('div',{class:'row2'},field('Style',style),field('Display',mode)),field('Where',where),field('Link to a page',page,'Only published pages are listed.'),field('Or enter a URL',link),field('Link label',label),h('div',{class:'row2'},field('Starts',st),field('Ends',en)),h('div',{class:'row2'},h('label',{class:'check'},enabled,' Enabled'),h('label',{class:'check'},dismiss,' Visitors can dismiss')),h('div',{class:'btnrow'},h('button',{class:'btn danger',type:'button',text:'Delete announcement',onclick:function(){V.announcements.splice(i,1);mark();draw();}}))));
        });
        if(!V.announcements.length)list.appendChild(h('p',{class:'hint',text:'No announcements yet.'}));
      }
      var saveBtn=h('button',{class:'btn primary',type:'button',text:'Save announcements',onclick:function(){save(ctx,V,saveBtn);}});
      var add=h('button',{class:'btn',type:'button',text:'New announcement',onclick:function(){V.announcements.push({id:Math.random().toString(36).slice(2,10),text:'',style:'info',mode:'bar',where:'all',enabled:true,dismissible:true});mark();draw();}});
      root.appendChild(h('h2',{text:'Announcements'}));root.appendChild(h('p',{class:'hint',text:'Manage visitor notices independently from Settings. Announcements can link to any published temporary page or an external URL. Their own start and end dates control when the notice appears.'}));
      root.appendChild(h('div',{class:'btnrow'},add,saveBtn,dirty));root.appendChild(list);draw();return root;
    });
  }
  window.SparkContent={pages:pages,announcements:announcements};
})();

(function(){
  'use strict';
  var dataEl=document.getElementById('doodle-data');
  if(!dataEl)return;
  var items=[];try{items=JSON.parse(dataEl.textContent||'[]');}catch(e){return;}
  if(!items.length)return;
  var active=null,dialog=null,frame=null;
  function close(){if(!dialog)return;dialog.classList.remove('is-open');dialog.setAttribute('aria-hidden','true');if(frame)frame.srcdoc='';document.body.classList.remove('doodle-open');active=null;}
  function open(slug){
    var d=items.find(function(x){return x.slug===slug;});if(!d)return;
    if(!dialog){
      dialog=document.createElement('div');dialog.className='doodle-modal';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','SparkNews Doodle');dialog.setAttribute('aria-hidden','true');
      var shell=document.createElement('section');shell.className='doodle-modal-shell';
      var bar=document.createElement('header');bar.className='doodle-modal-bar';
      var label=document.createElement('span');label.className='doodle-modal-label';label.textContent='SPARKNEWS DOODLE';
      var closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.className='doodle-modal-close';closeBtn.setAttribute('aria-label','Close Doodle');closeBtn.textContent='×';closeBtn.addEventListener('click',close);
      bar.append(label,closeBtn);
      frame=document.createElement('iframe');frame.className='doodle-modal-frame';frame.title='Interactive Doodle';frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('referrerpolicy','no-referrer');
      shell.append(bar,frame);dialog.appendChild(shell);dialog.addEventListener('click',function(e){if(e.target===dialog)close();});document.body.appendChild(dialog);
    }
    active=d;dialog.querySelector('.doodle-modal-label').textContent=d.title||'SPARKNEWS DOODLE';
    frame.srcdoc=d.html||'<main style="font:16px system-ui;padding:30px">This Doodle has no experience yet.</main>';
    dialog.classList.add('is-open');dialog.setAttribute('aria-hidden','false');document.body.classList.add('doodle-open');
    dialog.querySelector('button').focus();
  }
  function bannerDocument(html){
    var fit='<script>(function(){function report(){var h=Math.max(document.documentElement?document.documentElement.scrollHeight:0,document.body?document.body.scrollHeight:0);parent.postMessage({type:"sparknews-doodle-size",height:h},"*")}window.addEventListener("load",report);window.addEventListener("resize",report);if(window.ResizeObserver){new ResizeObserver(report).observe(document.documentElement)}setTimeout(report,80);setTimeout(report,350);})();<\\/script>';
    return /<\\/body\\s*>/i.test(html)?html.replace(/<\\/body\\s*>/i,fit+'</body>'):html+fit;
  }
  var banners=Array.prototype.slice.call(document.querySelectorAll('[data-doodle-banner]'));
  banners.forEach(function(banner){
    var d=items.find(function(x){return x.slug===banner.getAttribute('data-doodle-banner');});
    if(d&&d.banner_html){banner.style.height='190px';banner.srcdoc=bannerDocument(d.banner_html);}
  });
  window.addEventListener('message',function(e){
    if(!e.data)return;
    var banner=banners.find(function(x){return x.contentWindow===e.source;});
    if(!banner)return;
    if(e.data.type==='sparknews-doodle-size'){
      var max=Math.max(150,Math.min(420,Math.floor(window.innerHeight*.68)));
      var h=Math.max(150,Math.min(max,Number(e.data.height)||190));
      banner.style.height=h+'px';
    }else if(e.data.type==='sparknews-open-doodle'){
      open(banner.getAttribute('data-doodle-banner'));
    }
  });
  document.addEventListener('click',function(e){
    var link=e.target.closest('[data-doodle-open]');if(!link)return;
    e.preventDefault();open(link.getAttribute('data-doodle-open'));
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&dialog&&dialog.classList.contains('is-open'))close();});
  window.SparkDoodles={open:open,close:close};
})();
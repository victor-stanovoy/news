/* SparkNews training course: journalism basics, our policies, the app, then each tool step by step in practice mode.
   Practice mode is only a picture of the tool: it never reads or writes the website. To change a lesson or a question, edit the lists below. */
window.SparkTraining = (function () {
  'use strict';

  /* reading lessons. blocks: [heading, [points]]. quiz: [question, [answers], index of the right one] */
  var JOURNALISM = [
    { id: 'j-news', title: 'What makes a story', blocks: [
      ['News, in short', ['News is something true, relevant to your readers, and new to them.', 'Before writing, answer: who, what, when, where, why and how.', 'Put the most important fact first. Detail and background come after, so a reader who stops early still has the point.']],
      ['Keep the kinds apart', ['Reporting says what happened. Analysis explains it. Opinion argues a view.', 'Label analysis, opinion, satire and sponsored content clearly.', 'Predictions are not facts. Write them as predictions and say whose they are.']]],
      quiz: [['What belongs in the opening paragraph?', ['The history of the topic', 'The essential development and why it matters', 'A quotation to create suspense'], 1],
        ['You think a new school rule is unfair. Where can you say so?', ['In a news report, if you write it politely', 'In a piece clearly labelled as opinion', 'Nowhere, ever'], 1]] },
    { id: 'j-sources', title: 'Sources and checking', blocks: [
      ['Check before you write it', ['Use at least one reliable primary source where you reasonably can: documents, records, data, direct interviews.', 'Confirm important claims independently. A website repeating another website is not a second source.', 'Check names, dates, places, figures and quotations against the original.']],
      ['Interviews', ['Say who you are, that it is for SparkNews, why, and whether it may be published.', 'Ask permission before recording. Confirm the spelling of names.', 'Never invent a quote, a source, a photo or an interview.']]],
      quiz: [['Three blogs repeat the same claim from one post. How many sources is that?', ['Three', 'One', 'None are needed'], 1],
        ['You could not reach someone, but you know what they would have said. What now?', ['Write the quote for them', 'Say you could not reach them', 'Use AI to draft a likely quote'], 1]] },
    { id: 'j-fair', title: 'Headlines, fairness and people', blocks: [
      ['Headlines', ['A headline must match what the article actually establishes.', 'No false urgency, exaggeration or clickbait. Update it when the facts change.']],
      ['Right of reply', ['Before publishing a serious allegation about a person or organisation, ask them to respond and give them reasonable time.', 'If they do not answer, say so. Silence does not prove anything.']]],
      quiz: [['Someone does not answer your question about an allegation. You may write that…', ['they admitted it by staying silent', 'they did not respond', 'they are hiding something'], 1]] }
  ];
  var POLICY = [
    { id: 'p-writing', title: 'Writing standard and citations', blocks: [
      ['Every article', ['Headings and paragraphs are required. Each paragraph has one main idea.', 'Use lists and quotations only when they help the story.', 'Cite external sources. An uncited external source counts as plagiarism.', 'The default citation format is SparkNews 1st Edition. MLA 9th Edition is accepted across SparkNews and is required for quote sources.']],
      ['Advertising', ['Every standard article needs at least one approved in-article ad block, placed with the "Insert ad here" button.', 'Never paste your own ad code or change the ad numbers. Ask an editor about exceptions.']]],
      quiz: [['You used facts from a website but gave no citation. That is…', ['fine if you rewrote them', 'plagiarism', 'only a problem for opinion pieces'], 1],
        ['How do you add the required ad?', ['Paste code from any ad service', 'With the "Insert ad here" button', 'It is never required'], 1]] },
    { id: 'p-review', title: 'Review, AI and video games', blocks: [
      ['The review route', ['An article is checked for AI generation, plagiarism, trustworthy sources and citations, then goes to the Chief Editor, then the VIS Ideas Committee.', 'Political and global topics take extra steps, including weekly limits.', 'A third rewrite can end in rejection, so fix what was asked.']],
      ['AI tools', ['Limited help such as spelling, brainstorming or translation, only where your editor allows it.', 'AI is never a source of facts, and AI-written articles are sent back for rewriting.', 'Do not put private or source information into an AI service.']],
      ['Video games', ['A game is never evidence for a claim about the real world.', 'No playing games during lesson time or SparkNews work time, even for an article about that game.']]],
      quiz: [['May you hand in an AI-written article as your own reporting?', ['Yes, if you read it first', 'No', 'Only for short articles'], 1],
        ['A game shows a historical battle in detail. Can you cite it as proof of what happened?', ['Yes, if it looks realistic', 'No', 'Yes, with a screenshot'], 1]] },
    { id: 'p-safety', title: 'Privacy, safety and corrections', blocks: [
      ['Students and privacy', ['Never publish home addresses, private numbers, personal emails, timetables or live locations.', 'Check consent and school rules before publishing identifiable photos or interviews of minors.', 'Take safeguarding concerns to the responsible adult. Do not investigate them alone.']],
      ['Corrections', ['Correct real errors quickly. Add a visible "Correction" or "Updated" note saying what changed and when.', 'Never silently rewrite a material mistake.']],
      ['Your account', ['Your account is yours alone. Never share a password or use someone else\'s.', 'Report a lost device or a strange sign-in to an admin straight away.']]],
      quiz: [['You published a wrong date that matters. What do you do?', ['Change it quietly', 'Change it and add a correction note', 'Delete the article'], 1],
        ['A friend wants to use your login for one upload. You…', ['share it once', 'say no: they need their own account', 'share it and change it next month'], 1],
        ['A student tells you something worrying about their safety. You…', ['investigate it yourself', 'take it to the responsible adult', 'publish it as a warning'], 1]] },
    { id: 'p-deadlines', title: 'Deadlines and teamwork', blocks: [
      ['Working days', ['Working days are Monday to Friday. Business days, for outside meetings, are Tuesday to Thursday.', 'Each assignment gets a planning range, for example 2 to 4 working days for general news and 10 to 20 for investigations. Your editor agrees the date with you.', 'Need more time? Tell your editor before the deadline and suggest a new date.']]],
      quiz: [['You will miss a deadline. What is expected?', ['Say nothing and finish later', 'Tell your editor beforehand and suggest a new date', 'Hand in unchecked work'], 1]] }
  ];
  var APP = { id: 'a-workspace', title: 'Finding your way around', blocks: [
    ['The workspace', ['The menu bar at the top has File, the tool groups and Help.', 'The narrow bar on the left has one button per tool. Every tool has its own page.', 'The bar at the bottom shows where you are and your role.']],
    ['Saving and publishing', ['Your article is saved by itself a few seconds after you stop typing.', 'Writers save drafts. Editors and admins publish.', '"Update website" makes published changes appear online.', 'While you are on air, other tools open in a new tab so the broadcast keeps running. Do not close the studio tab.']]],
    quiz: [['Who can publish an article?', ['Anyone signed in', 'Editors and admins', 'Writers, after saving twice'], 1],
      ['You are on air and need another tool. What happens?', ['The broadcast stops', 'The tool opens in a new tab', 'You cannot open tools'], 1]] };

  /* practice lessons. ui: [id, kind, label, options]; steps: [control id, what to tell them]. kinds: text, area, select, check, button */
  function P(id, who, title, ui, steps) { return { id: 't-' + id, who: who, title: title, ui: ui, steps: steps }; }
  var TOOLS = [
    P('articles', 0, 'Articles', [['new', 'button', '+ New article'], ['head', 'text', 'Headline'], ['body', 'area', 'Article text'], ['ad', 'button', 'Insert ad here'], ['sec', 'select', 'Section', ['School', 'Sport', 'Science']], ['prev', 'button', 'Preview'], ['save', 'button', 'Save draft']],
      [['new', 'Start a new article.'], ['head', 'Type a headline that says exactly what happened.'], ['body', 'Write a first paragraph with the main fact.'], ['ad', 'Place the required ad block.'], ['sec', 'Choose the section.'], ['prev', 'Always read the preview.'], ['save', 'Save your draft. An editor publishes it.']]),
    P('publish', 1, 'Checking and publishing', [['open', 'button', 'Open a draft'], ['src', 'check', 'I checked names, facts, quotes and citations'], ['img', 'check', 'The image has a credit and we may use it'], ['pub', 'button', 'Publish'], ['upd', 'button', 'Update website']],
      [['open', 'Open the writer\'s draft.'], ['src', 'Check it against the sources, then tick this.'], ['img', 'Check the picture and its credit.'], ['pub', 'Publish the article.'], ['upd', 'Put the change online.']]),
    P('series', 1, 'Series', [['new', 'button', '+ New series'], ['name', 'text', 'Series title'], ['add', 'button', '+ Add to series'], ['save', 'button', 'Save details']],
      [['new', 'Create a series for connected articles.'], ['name', 'Give it a clear title.'], ['add', 'Add the first article. The order is the reading order.'], ['save', 'Save.']]),
    P('archive', 0, 'Archive', [['q', 'text', 'Search the archive'], ['type', 'select', 'Type', ['Document', 'Issue', 'Photo']], ['open', 'button', 'Open']],
      [['q', 'Search for an old issue.'], ['type', 'Narrow it by type.'], ['open', 'Open the item. The staff archive is private: do not pass it on.']]),
    P('moderation', 1, 'Moderation', [['open', 'button', 'Open the reported comment'], ['why', 'text', 'Why it is hidden (the author sees this)'], ['hide', 'button', 'Hide'], ['done', 'button', 'Close the report']],
      [['open', 'Read the report and the comment in context.'], ['why', 'Write a short, polite, factual reason.'], ['hide', 'Hide it.'], ['done', 'Close the report. Safety concerns also go to the responsible adult.']]),
    P('analytics', 1, 'Analytics', [['range', 'select', 'Period', ['7 days', '30 days', '90 days']], ['ref', 'button', 'Refresh'], ['csv', 'button', 'Download CSV']],
      [['range', 'Choose the period.'], ['ref', 'Load the numbers. They never justify clickbait.'], ['csv', 'Download them for a report.']]),
    P('social', 1, 'Social posts', [['pick', 'select', 'Article', ['Science fair results', 'New library hours']], ['cap', 'area', 'Caption'], ['dl', 'button', 'Download all (.zip)']],
      [['pick', 'Choose a published article.'], ['cap', 'Write a caption that is as accurate as the article.'], ['dl', 'Download the slides.']]),
    P('newsletter', 1, 'Newsletter', [['look', 'select', 'Look', ['Weekly briefing', 'Breaking news']], ['sub', 'text', 'Subject'], ['add', 'button', 'Add stories'], ['test', 'button', 'Send me a test'], ['send', 'button', 'Send to subscribers']],
      [['look', 'Choose a look.'], ['sub', 'Write an honest subject line.'], ['add', 'Add published stories.'], ['test', 'Always send yourself a test first.'], ['send', 'Then send. A sent email cannot be taken back.']]),
    P('polls', 1, 'Polls', [['new', 'button', 'New poll'], ['q', 'text', 'Question'], ['ans', 'area', 'One answer per line'], ['save', 'button', 'Save'], ['close', 'button', 'Close poll']],
      [['new', 'Start a poll.'], ['q', 'Ask a neutral question.'], ['ans', 'Give fair answers, one per line.'], ['save', 'Save it.'], ['close', 'Close it when it is over.']]),
    P('radio', 1, 'Radio studio', [['chan', 'select', 'Channel', ['SparkNews Radio']], ['mic', 'check', 'Microphone checked, level meter moves'], ['title', 'text', 'Show title'], ['go', 'button', 'Go live'], ['stop', 'button', 'End broadcast']],
      [['chan', 'Choose the channel.'], ['mic', 'Check the microphone before every show.'], ['title', 'Name the show.'], ['go', 'Go live. Keep this tab open.'], ['stop', 'End the broadcast when you finish.']]),
    P('tv', 1, 'TV studio', [['chan', 'select', 'Channel', ['SparkNews TV']], ['cam', 'check', 'Everyone in the picture agreed to be filmed'], ['title', 'text', 'Show title'], ['go', 'button', 'Go live'], ['stop', 'button', 'End broadcast']],
      [['chan', 'Choose the channel.'], ['cam', 'Check consent, especially for minors.'], ['title', 'Name the show.'], ['go', 'Go live.'], ['stop', 'End the broadcast.']]),
    P('schedule', 1, 'Schedule', [['prog', 'text', 'Search programmes'], ['add', 'button', 'Add'], ['time', 'select', 'starts', ['16:00', '17:00']], ['save', 'button', 'Save']],
      [['prog', 'Find the programme in the library.'], ['add', 'Add it to the day.'], ['time', 'Set the start time.'], ['save', 'Save the schedule.']]),
    P('team', 2, 'Team', [['mail', 'text', 'Email'], ['role', 'select', 'Role', ['Writer Trainee', 'Editor Trainee', 'Admin Trainee']], ['add', 'button', 'Add to team'], ['copy', 'button', 'Copy password'], ['appr', 'button', 'Approve trainee']],
      [['mail', 'Type the new person\'s email.'], ['role', 'Start them as a trainee.'], ['add', 'Add them. A temporary password is made.'], ['copy', 'Give it to that person only.'], ['appr', 'Approve a trainee only after checking they are ready.']]),
    P('pages', 2, 'Pages', [['new', 'button', 'New page'], ['title', 'text', 'Page title'], ['state', 'select', 'Status', ['Draft', 'Published']], ['save', 'button', 'Save page']],
      [['new', 'Create a page.'], ['title', 'Give it a title.'], ['state', 'Keep it a draft until it is checked.'], ['save', 'Save.']]),
    P('announcements', 2, 'Announcements', [['msg', 'text', 'Announcement message'], ['save', 'button', 'Save announcements']],
      [['msg', 'Write a short, factual message. Everyone sees it.'], ['save', 'Save.']]),
    P('badges', 2, 'Staff badges', [['new', 'button', 'New badge'], ['name', 'text', 'Name'], ['save', 'button', 'Save'], ['print', 'button', 'Print this badge']],
      [['new', 'Create a badge for a team member.'], ['name', 'Enter only what belongs on a badge.'], ['save', 'Save.'], ['print', 'Print it.']]),
    P('policy', 2, 'Policy book', [['edit', 'button', 'Edit a section'], ['text', 'area', 'Section text'], ['save', 'button', 'Save']],
      [['edit', 'Only change rules that were agreed.'], ['text', 'Write the agreed wording.'], ['save', 'Save. The website shows it after an update.']]),
    P('doodles', 2, 'Doodles', [['new', 'button', '+ New Doodle'], ['view', 'button', 'Refresh preview'], ['save', 'button', 'Save Doodles']],
      [['new', 'Create a Doodle.'], ['view', 'Test it in the preview first.'], ['save', 'Save.']]),
    P('settings', 2, 'Settings', [['cat', 'select', 'Category', ['Appearance', 'Publishing', 'Growth & privacy']], ['maint', 'check', 'I know this changes the whole website'], ['save', 'button', 'Save settings']],
      [['cat', 'Choose a category.'], ['maint', 'Settings affect every reader. Keys and passwords are never shared.'], ['save', 'Save.']])
  ];

  var LEVEL = { writer: 0, editor: 1, admin: 2 };
  function courseFor(role) {
    var lvl = LEVEL[String(role).replace('_trainee', '')] || 0;
    return [['Journalism', JOURNALISM], ['Our policies', POLICY], ['Using the app', [APP]], ['Tools, step by step', TOOLS.filter(function (t) { return t.who <= lvl; })]];
  }

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, me = ctx.me, toast = ctx.toast;
    var trainee = /_trainee$/.test(me.role), parts = courseFor(me.role);
    var all = parts.reduce(function (a, p) { return a.concat(p[1]); }, []);
    var done = {}; (me.training || []).forEach(function (id) { done[id] = true; });
    var side = h('nav', { class: 'lessons', 'aria-label': 'Lessons' }), main = h('div', { class: 'lesson' }), cur = null;

    function count() { return all.filter(function (l) { return done[l.id]; }).length; }
    function firstOpen() { return all.filter(function (l) { return !done[l.id]; })[0] || null; }
    function open(l) { return !trainee || done[l.id] || l === firstOpen(); }

    function paint() {
      side.replaceChildren.apply(side, parts.reduce(function (a, p) {
        return a.concat([h('h3', { text: p[0] })], p[1].map(function (l) {
          return h('button', { type: 'button', class: l === cur ? 'on' : '', disabled: !open(l), onclick: function () { show(l); } },
            h('span', { class: 'mark', text: done[l.id] ? '\u2713' : '' }), h('span', { text: l.title }));
        }));
      }, []));
    }

    function header(l) {
      return [h('h2', { text: l ? l.title : 'Course finished' }), h('div', { text: count() + ' of ' + all.length + ' lessons passed' }),
        h('div', { class: 'progress' }, h('i', { style: 'width:' + Math.round(100 * count() / all.length) + '%' }))];
    }

    function pass(l, button) {
      var finished = all.every(function (x) { return x.id === l.id || done[x.id]; });
      button.disabled = true;
      sb.rpc('training_pass', { p_lesson: l.id, p_finished: finished }).then(function (r) {
        if (r.error) { button.disabled = false; return toast('Could not save your progress: ' + ctx.errText(r.error), true); }
        done[l.id] = true; me.training = Object.keys(done); if (finished) me.trainingDone = new Date().toISOString();
        show(firstOpen());
      });
    }
    function nextButton(l) {
      var b = h('button', { class: 'btn primary big', type: 'button', text: 'Next lesson', onclick: function () { pass(l, b); } });
      return b;
    }

    function reading(l) {
      var sets = l.quiz.map(function (q, i) {
        return h('fieldset', {}, h('legend', { text: q[0] }), q[1].map(function (a, n) {
          return h('label', {}, h('input', { type: 'radio', name: l.id + '-' + i, value: n }), a);
        }));
      });
      var out = h('div'), check = h('button', { class: 'btn primary big', type: 'submit', text: 'Check my answers' });
      var form = h('form', { class: 'quiz', onsubmit: function (ev) {
        ev.preventDefault();
        var wrong = 0;
        sets.forEach(function (set, i) {
          var c = set.querySelector('input:checked'), ok = !!c && Number(c.value) === l.quiz[i][2];
          set.className = ok ? 'right' : 'wrong'; if (!ok) wrong++;
        });
        if (wrong) return out.replaceChildren(h('div', { class: 'msg err', text: 'Not yet: ' + wrong + ' to fix. Read the lesson again and try once more.' }));
        check.remove(); out.replaceChildren(h('div', { class: 'msg ok', text: 'All correct.' }), nextButton(l));
      } }, h('h4', { text: 'Check yourself' }), sets, check, out);
      return l.blocks.map(function (b) { return [h('h4', { text: b[0] }), h('ul', {}, b[1].map(function (t) { return h('li', { text: t }); }))]; }).concat([form]);
    }

    function practice(l) {
      var step = 0, els = {}, coach = h('div', { class: 'coach', role: 'status' }), after = h('div');
      function tell() {
        Object.keys(els).forEach(function (k) { els[k].box.classList.remove('target'); });
        if (step >= l.steps.length) { coach.className = 'coach done'; coach.textContent = 'Well done. You have used this tool from start to finish.'; after.replaceChildren(nextButton(l)); return; }
        coach.textContent = 'Step ' + (step + 1) + ' of ' + l.steps.length + ': ' + l.steps[step][1];
        els[l.steps[step][0]].box.classList.add('target');
      }
      function did(id) { if (step < l.steps.length && l.steps[step][0] === id) { step++; tell(); } }
      var buttons = [], fields = [];
      l.ui.forEach(function (u) {
        var id = u[0], kind = u[1], el, box;
        if (kind === 'button') {
          el = h('button', { class: 'btn', type: 'button', text: u[2], onclick: function () { did(id); } });
          els[id] = { box: el }; buttons.push(el); return;
        }
        if (kind === 'check') {
          el = h('input', { type: 'checkbox', onchange: function () { if (el.checked) did(id); } });
          box = h('label', { class: 'check' }, el, u[2]);
        } else {
          if (kind === 'select') el = h('select', { onchange: function () { if (el.value) did(id); } }, [h('option', { value: '', text: 'Choose\u2026' })].concat(u[3].map(function (o) { return h('option', { value: o, text: o }); })));
          else {
            el = h(kind === 'area' ? 'textarea' : 'input', kind === 'area' ? { rows: 3 } : { type: 'text', autocomplete: 'off' });
            var finish = function () { if (el.value.trim().length >= 3) did(id); };
            el.addEventListener('change', finish);
            el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && kind !== 'area') { ev.preventDefault(); finish(); } });
          }
          box = h('label', { class: 'field' }, h('span', { text: u[2] }), el, kind === 'select' ? null : h('small', { text: kind === 'area' ? 'Click outside the box when you are done.' : 'Press Enter when you are done.' }));
        }
        els[id] = { box: box }; fields.push(box);
      });
      var mock = h('div', { class: 'mock' }, h('div', { class: 'mocktitle' }, h('span', { text: l.title }), h('span', { text: 'Practice mode: nothing is saved' })), fields, h('div', { class: 'mockrow' }, buttons));
      tell();
      return [coach, mock, h('p', {}, h('button', { class: 'link', type: 'button', text: 'Start this practice again', onclick: function () { show(l); } })), after];
    }

    function show(l) {
      cur = l;
      if (!l) {
        main.replaceChildren.apply(main, header(null).concat([h('div', { class: 'msg ok', text: trainee ? 'You have finished. An admin now checks and approves you. After that, reload this page to use your tools.' : 'You have passed every lesson.' }),
          h('p', { class: 'hint', text: 'You can open any lesson again from the list.' })]));
      } else {
        main.replaceChildren.apply(main, header(l).concat(l.steps ? practice(l) : reading(l)).reduce(function (a, x) { return a.concat(x); }, []));
      }
      main.scrollTop = 0;
      paint();
    }

    show(firstOpen());
    return h('div', { class: 'course' }, side, main);
  }
  return { mount: mount, courseFor: courseFor };
})();

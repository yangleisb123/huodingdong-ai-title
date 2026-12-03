(() => {
  'use strict';
  const path = '/member/product/tiktok/publish';
  const onPage = () => location.pathname.replace(/\/$/, '') === path;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const normalize = value => (value || '').replace(/\s+/g, ' ').trim();
  const visible = node => Boolean(node?.isConnected && node.getClientRects().length &&
    getComputedStyle(node).visibility === 'visible');
  const controls = 'button,[role="button"]';
  const named = (root, name) => [...root.querySelectorAll(controls)]
    .filter(node => visible(node) && normalize(node.textContent) === name);
  const titleSelector = '#productBase input[placeholder="产品标题"]';
  const sourceSelector = 'input[placeholder="货源链接"],input[aria-label="货源链接"],input[title="货源链接"]';
  const err = message => new Error(message);

  function editor() {
    const fields = [...document.querySelectorAll(titleSelector)].filter(visible);
    if (fields.length !== 1) return null;
    const field = fields[0];
    for (let root = field.parentElement; root && root !== document.body; root = root.parentElement) {
      const save = named(root, '保存修改'), cancel = named(root, '取消');
      if (save.length !== 1 || cancel.length !== 1) continue;
      const sources = [...root.querySelectorAll(sourceSelector)].filter(visible);
      return { root, field, save: save[0], cancel: cancel[0], source: sources[0]?.value || '' };
    }
    return null;
  }

  function firstImage(view) {
    const frames = [...view.root.querySelectorAll('#productBase iframe.tox-edit-area__iframe')].filter(visible);
    if (frames.length !== 1) return '';
    try {
      const image = frames[0].contentDocument?.querySelector('#tinymce img:not([data-mce-bogus])');
      const url = image?.currentSrc || image?.src || '';
      return /^https:\/\//i.test(url) || /^data:image\//i.test(url) ? url : '';
    } catch { return ''; }
  }

  function rows() {
    const result = [];
    for (const row of document.querySelectorAll('.virtual-table-tr--line')) {
      const edits = named(row, '编辑');
      const box = row.querySelector('input[type="checkbox"],[role="checkbox"]');
      const title = normalize(row.children[1]?.querySelector('[title]')?.getAttribute('title'));
      const text = normalize(row.textContent);
      const id = text.match(/货源\s*ID\s*[：:]\s*(\d+)/i)?.[1];
      const time = text.match(/创建时间\s*[：:]\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/)?.[1];
      if (edits.length !== 1 || !box || !id || !time || !title) continue;
      result.push({ key: id + '@' + time, id, time, title, edit: edits[0],
        checked: Boolean(box.checked || box.getAttribute('aria-checked') === 'true') });
    }
    return result;
  }

  const minTitleLength = 200;

  function scrollContainer() {
    const row = document.querySelector('.virtual-table-tr--line');
    for (let el = row?.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return document.scrollingElement || document.documentElement;
  }

  async function locateRow(key) {
    const match = () => rows().filter(row => row.key === key);
    let found = match();
    if (found.length === 1) return found[0];
    if (found.length > 1) throw err('当前页找到多条相同记录，请核对原页面。');
    const scroller = scrollContainer();
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxScroll <= 0) return null;
    const step = Math.max(240, Math.floor(scroller.clientHeight * 0.65));
    const positions = [0];
    for (let y = step; y < maxScroll; y += step) positions.push(y);
    positions.push(maxScroll);
    for (const y of positions) {
      scroller.scrollTop = y;
      scroller.dispatchEvent(new Event('scroll'));
      await sleep(160);
      found = match();
      if (found.length === 1) return found[0];
      if (found.length > 1) throw err('当前页找到多条相同记录，请核对原页面。');
    }
    return null;
  }

  const rowFor = key => {
    const matches = rows().filter(row => row.key === key);
    if (matches.length !== 1) throw err('当前页找不到唯一的可编辑记录，请核对原页面。');
    return matches[0];
  };

  async function wait(read, message, timeout = 5500) {
    const end = Date.now() + timeout;
    while (onPage() && Date.now() < end) {
      const value = read();
      if (value) return value;
      await sleep(90);
    }
    throw err(message);
  }

  function belongs(view, row) {
    if (!view?.field.value || !view.source) return false;
    try {
      const url = new URL(view.source);
      const match = [...url.searchParams.values()].includes(row.id) ||
        url.pathname.split('/').some(segment => segment === row.id || segment === row.id + '.html');
      return match && row.title === normalize(view.field.value);
    } catch { return false; }
  }

  async function openRow(key) {
    if (editor() || [...document.querySelectorAll(titleSelector)].some(visible))
      throw err('请先关闭当前商品编辑窗口。');
    const row = await locateRow(key);
    if (!row) throw err('当前页找不到唯一的可编辑记录，请核对原页面。');
    row.edit.click();
    return wait(() => {
      const view = editor();
      return belongs(view, row) && view;
    }, '未能确认打开的是所选记录。请关闭编辑窗口并检查当前页。', 12000);
  }

  async function closeEditor(view) {
    if (editor()?.field !== view.field) throw err('商品编辑窗口已变化，请检查原页面。');
    const closed = () => ![...document.querySelectorAll(titleSelector)].some(visible);
    view.cancel.click();
    const result = await wait(() => closed() ? true : discardConfirmation(), '未能关闭商品编辑窗口。');
    if (result !== true) {
      if (!visible(view.field)) throw err('商品编辑窗口已变化，请检查原页面。');
      result.click();
      await wait(closed, '确认离开后，商品编辑窗口仍打开。');
    }
  }

  function discardConfirmation() {
    const message = '还没保存修改，离开后将不会保存修改，是否确认离开？';
    const matches = named(document, '确认').filter(button => {
      for (let node = button.parentElement; node && node !== document.body; node = node.parentElement) {
        if (node.querySelector(titleSelector)) break;
        if (normalize(node.textContent).includes(message) && named(node, '取消').length === 1) return true;
      }
      return false;
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function snapshot(view) {
    const original = view.field.value;
    const image = firstImage(view);
    if (!original.trim()) throw err('当前商品没有原标题。');
    if (!image) throw err('图文描述首图未加载或不可读取。');
    return { original, image, source: view.source };
  }

  async function inlineImage(url) {
    if (!url.startsWith('https:')) return '';
    try {
      const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(7000) });
      const kind = response.headers.get('Content-Type')?.split(';')[0];
      if (!response.ok || !/^image\/(jpeg|png|webp|gif)$/i.test(kind || '')) return '';
      const reader = response.body.getReader();
      const chunks = [];
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 5_000_000) { await reader.cancel(); return ''; }
        chunks.push(value);
      }
      return await new Promise((resolve, reject) => {
        const file = new FileReader();
        file.onload = () => resolve(file.result);
        file.onerror = reject;
        file.readAsDataURL(new Blob(chunks, { type: kind }));
      });
    } catch { return ''; }
  }

  function validation(title) {
    if (typeof title !== 'string' || !/^[\x20-\x7e]+$/.test(title) || !/[A-Za-z]/.test(title) ||
        title.length > 255 || /^(\s*(title:|[-*] |\d+\. )|SKIP$)/i.test(title)) {
      return '请输入一行不超过 255 字符的英文标题。';
    }
    if (title.length < minTitleLength) {
      return '标题不足 ' + minTitleLength + ' 字符（当前 ' + title.length + ' 字符），请补充后再保存。';
    }
    if (/https?:|www\.|@/i.test(title)) {
      return '标题含站外联系方式。';
    }
    const counts = new Map();
    for (const word of title.toLowerCase().match(/[a-z]+/g) || []) {
      if (['a','an','and','for','in','of','or','the','to','with'].includes(word)) continue;
      counts.set(word, (counts.get(word) || 0) + 1);
      if (counts.get(word) > 2) return '关键词重复超过两次：' + word;
    }
    if (title === title.toUpperCase()) return '请避免全大写标题。';
    return '';
  }

  function fill(view, title) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(view.field, title);
    view.field.dispatchEvent(new Event('input', { bubbles: true }));
    view.field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = [
    ':host{all:initial;position:fixed;z-index:2147483647;right:22px;top:80px;color:#172437;font:14px system-ui,sans-serif}',
    'section,article{box-sizing:border-box}section{width:min(500px,calc(100vw - 36px));max-height:75vh;overflow:auto;background:#fff;padding:16px;border:1px solid #b8c7db;border-radius:12px;box-shadow:0 8px 32px #152d5333}',
    'nav{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}button{font:inherit;cursor:pointer;background:#eef4ff;color:#123f82;border:1px solid #c8d9f5;border-radius:6px;padding:7px 10px}',
    'button.primary{color:white;background:#1457ba;border-color:#1457ba}button:disabled{opacity:.55;cursor:default}h2{font-size:16px;margin:0 0 10px}p{margin:8px 0;overflow-wrap:anywhere}article{border-top:1px solid #dce4ef;padding:10px 0}',
    'textarea{box-sizing:border-box;width:100%;min-height:65px;margin:5px 0;font:inherit;color:inherit;padding:6px}label{display:block}small{color:#536781;overflow-wrap:anywhere}.warning{color:#9f350f}',
    '.veil{position:fixed;inset:0;background:transparent;z-index:-1}.count{margin-left:auto}img{width:42px;height:42px;object-fit:cover;float:right;margin-left:8px;border-radius:5px}'
  ].join('');
  const container = document.createElement('div');
  shadow.append(style, container);
  document.documentElement.append(host);
  let items = [], panel = false, busy = false, status = '';
  let generatingSingle = false;

  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function button(parent, text, run, { disabled = false, primary = false } = {}) {
    const node = element('button', text, parent);
    node.type = 'button';
    node.disabled = disabled;
    if (primary) node.className = 'primary';
    node.addEventListener('click', run);
    return node;
  }

  function render() {
    host.hidden = !onPage();
    container.replaceChildren();
    if (host.hidden) return;
    const pageLocked = busy && !generatingSingle;
    if (pageLocked) element('div', '', container).className = 'veil';
    const bar = element('nav', '', container);
    if (!panel) {
      button(bar, generatingSingle ? '正在生成标题…' : 'AI 改名', single, { disabled: busy, primary: true });
      button(bar, '批量 AI 改名', batch, { disabled: busy });
      button(bar, '设置', settings);
      if (items.length) button(bar, '查看结果', () => { panel = true; render(); });
      return;
    }
    const section = element('section', '', container);
    element('h2', 'TikTok 产品 AI 改名', section);
    const actions = element('nav', '', section);
    button(actions, '关闭', () => { panel = false; render(); }, { disabled: pageLocked });
    button(actions, '设置', settings, { disabled: pageLocked });
    const pending = items.filter(item => item.key && !item.saved && !item.recorded);
    button(actions, '重试失败项', () => work(async () => {
      for (const item of pending) await prepareRow(item);
    }), { disabled: busy || !pending.length });
    button(actions, '保存选中的标题', saveBatch, {
      disabled: busy || !items.some(item => item.key && item.selected && !item.saved && !item.uncertain),
      primary: true
    });
    if (status) element('p', status, section).setAttribute('role', 'status');
    for (const item of items) {
      const card = element('article', '', section);
      if (item.key) element('small', item.id + ' · ' + item.time, card);
      element('p', item.original || '等待读取商品', card);
      if (item.error) element('p', item.error, card).className = 'warning';
      if (item.saved) { element('p', '已保存：' + item.title, card); continue; }
      if (!item.hasTitle) continue;
      if (item.uncertain) { element('p', '待核对：' + item.title, card); continue; }
      if (item.key) {
        const label = element('label', '', card);
        const check = element('input', '', label);
        check.type = 'checkbox';
        check.checked = item.selected;
        check.disabled = busy;
        check.addEventListener('change', () => { item.selected = check.checked; render(); });
        label.append(' 保存这条');
      }
      const field = element('textarea', '', card);
      field.setAttribute('aria-label', '候选标题');
      field.value = item.title;
      field.disabled = busy;
      const count = element('small', item.title.length + ' / 200–255 字符', card);
      field.addEventListener('input', () => {
        item.title = field.value;
        count.textContent = field.value.length + ' / 200–255 字符';
      });
      if (!item.key) button(card, '填入标题框', () => applySingle(item), { disabled: busy, primary: true });
    }
  }

  function settings() { chrome.runtime.sendMessage({ type: 'settings' }).catch(() => {}); }

  async function work(run, { singleGeneration = false } = {}) {
    if (busy) return;
    generatingSingle = singleGeneration;
    panel = busy = true;
    status = '';
    render();
    try { await run(); }
    catch (error) { status = error.message; }
    finally { busy = false; generatingSingle = false; render(); }
  }

  async function generate(item) {
    if (/(情趣内衣|连体衣|内衣|渔网开档|开裆)/.test(item.original)) {
      item.error = '原标题显示商品不属于仿真花，已跳过。';
      item.recorded = true;
      return;
    }
    const message = { type: 'generate', original: item.original, image: item.image };
    let result = await chrome.runtime.sendMessage(message);
    if (result?.needInline) result = await chrome.runtime.sendMessage({ ...message, inline: await inlineImage(item.image) });
    if (!result?.title) throw err(result?.error || '扩展未收到模型响应。');
    item.recorded = true;
    if (/^SKIP$/i.test(result.title)) { item.error = '模型判断该商品不适用仿真花提示词。'; return; }
    item.title = result.title;
    item.hasTitle = true;
    item.error = validation(item.title);
    item.selected = !item.error;
  }

  function single() {
    work(async () => {
      items = [];
      const view = editor();
      if (!view) throw err('请先点商品的「编辑」，打开基本信息。');
      const item = { ...snapshot(view), field: view.field };
      items.push(item);
      status = '正在生成标题…';
      render();
      try { await generate(item); }
      catch (error) { item.error = error.message; }
      status = '检查候选标题后可填入表单。';
    }, { singleGeneration: true });
  }

  function applySingle(item) {
    try {
      const title = item.title.trim();
      const problem = validation(title);
      if (problem) throw err(problem);
      const view = editor();
      if (view?.field !== item.field || view.source !== item.source ||
          view.field.value !== item.original || firstImage(view) !== item.image)
        throw err('当前商品或标题已变化，请重新生成后再填入。');
      if (view.field.maxLength > 0 && title.length > view.field.maxLength)
        throw err('标题超过产品标题输入框允许的长度。');
      fill(view, title);
      status = '已填入标题框。请点击编辑页右下角的「保存修改」。';
    } catch (error) { status = error.message; }
    render();
  }

  async function prepareRow(item) {
    item.error = '';
    status = '正在读取并生成 ' + item.id + '…';
    render();
    try {
      const view = await openRow(item.key);
      try {
        await wait(() => firstImage(view), '图文描述首图未加载或不可读取。', 12000);
        Object.assign(item, snapshot(view));
      } finally { await closeEditor(view); }
      await generate(item);
    } catch (error) { item.error = error.message; }
    status = '可编辑候选标题，勾选要保存的结果。';
    render();
  }

  function batch() {
    work(async () => {
      if (editor() || [...document.querySelectorAll(titleSelector)].some(visible))
        throw err('请先保存或关闭正在编辑的商品，再发起批量改名。');
      const selected = rows().filter(row => row.checked);
      if (!selected.length) throw err('请先勾选当前页可编辑的商品。');
      items = selected.map(({ key, id, time }) => ({ key, id, time }));
      for (const item of items) {
        if (editor() || [...document.querySelectorAll(titleSelector)].some(visible)) {
          item.error = '编辑窗口仍打开。关闭窗口后可重试此条。';
          continue;
        }
        await prepareRow(item);
      }
    });
  }

  const hasTitle = (row, title) => row.title === normalize(title);

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message.type !== 'readDraft') return;
    (async () => {
      if (!rows().length) return reply({ verified: false });
      const row = await locateRow(message.key).catch(() => null);
      reply({ verified: Boolean(row && hasTitle(row, message.title)) });
    })();
    return true;
  });

  function errorToast() {
    return [...document.querySelectorAll('.t-message.t-is-error,.t-message.t-is-warning,.t-notification.t-is-error')]
      .filter(visible)
      .map(node => normalize(node.textContent))
      .filter(Boolean)
      .join('；');
  }

  async function waitEditorReady(view, timeout = 8000) {
    const end = Date.now() + timeout;
    let quietSince = 0;
    while (onPage() && Date.now() < end) {
      const loading = [...view.root.querySelectorAll('.t-loading,.t-loading__overlay,[class*="loading"]')]
        .some(el => visible(el));
      const busyBtn = view.save.disabled || view.save.getAttribute('aria-disabled') === 'true' ||
        /loading/i.test(view.save.className);
      if (!loading && !busyBtn) {
        if (!quietSince) quietSince = Date.now();
        if (Date.now() - quietSince >= 1200) return;
      } else {
        quietSince = 0;
      }
      await sleep(150);
    }
  }

  function saveBatch() {
    work(async () => {
      const targets = items.filter(item => item.key && item.selected && !item.saved && !item.uncertain);
      for (const item of targets) {
        const title = item.title.trim();
        item.error = validation(title);
        if (item.error) continue;
        status = '正在保存 ' + item.id + '…';
        render();
        let clicked = false;
        let view;
        try {
          if (title === item.original) throw err('候选标题和原标题相同。');
          view = await openRow(item.key);
          const image = await wait(() => firstImage(view), '图文描述首图未加载或不可读取。', 12000)
            .catch(() => '');
          if (view.field.value !== item.original || view.source !== item.source || image !== item.image) {
            await closeEditor(view);
            throw err('原标题、货源链接或首图已变化，请重新生成。');
          }
          if (view.field.maxLength > 0 && title.length > view.field.maxLength) {
            await closeEditor(view);
            throw err('标题超过产品标题输入框允许的长度。');
          }
          await waitEditorReady(view);
          fill(view, title);
          if (view.save.disabled || view.save.getAttribute('aria-disabled') === 'true') {
            fill(view, item.original);
            await closeEditor(view);
            throw err('货叮咚保存按钮当前不可用。');
          }
          const priorToast = errorToast();
          const saveOutcome = () => {
            const toast = errorToast();
            if (toast && toast !== priorToast) return { rejected: toast };
            try { if (hasTitle(rowFor(item.key), title)) return { updated: true }; } catch {}
            return false;
          };
          clicked = true;
          view.save.click();
          let outcome = await wait(saveOutcome, '等待列表更新', 3500).catch(() => null);
          if (!outcome && visible(view.field) && !view.save.disabled && !/loading/i.test(view.save.className)) {
            await waitEditorReady(view, 4000);
            fill(view, title);
            view.save.click();
            outcome = await wait(saveOutcome, '等待列表更新', 7000).catch(() => null);
          } else if (!outcome) {
            outcome = await wait(saveOutcome, '等待列表更新', 5500).catch(() => null);
          }
          if (outcome?.rejected) {
            item.error = '货叮咚阻止保存：' + outcome.rejected;
            await closeEditor(view);
            continue;
          }
          const updated = Boolean(outcome?.updated);
          if (!updated || visible(view.field)) {
            status = '正在重新读取草稿箱，核对 ' + item.id + '…';
            render();
            const result = await chrome.runtime.sendMessage({ type: 'verifyDraft', key: item.key, title });
            if (!result?.verified) throw err('重新读取草稿箱后仍未确认新标题。请核对该条。');
            item.saved = true;
            const checkpoint = await chrome.runtime.sendMessage({ type: 'resumeAfterReload', items });
            if (!checkpoint?.ok) throw err('已确认保存，但无法保留剩余队列。请关闭编辑窗口后继续。');
            location.reload();
            return;
          }
          item.saved = true;
          const remaining = editor();
          if (remaining?.field === view.field) await closeEditor(remaining);
          else if (remaining) throw err('保存后编辑窗口已切换，请检查原页面。');
        } catch (error) {
          item.error = error.message;
          item.uncertain = clicked && !item.saved;
          if (clicked || editor()) {
            status = '批量保存已停止，请核对当前商品。';
            return;
          }
        }
      }
      status = '已保存 ' + items.filter(item => item.saved).length + ' 条。';
    });
  }

  render();
  chrome.runtime.sendMessage({ type: 'takeQueue' }).then(async queue => {
    if (!Array.isArray(queue) || !queue.length || busy || !onPage()) return;
    items = queue;
    panel = busy = true;
    status = '已核对保存结果，正在恢复草稿列表…';
    render();
    const next = items.find(item => item.selected && !item.saved && !item.uncertain && !validation(item.title.trim()));
    try {
      if (next) {
        await wait(() => rows().length > 0,
          '已保留候选标题。请切回原来的列表页，再点「保存选中的标题」。', 12000);
        const found = await locateRow(next.key);
        if (!found) throw err('已保留候选标题。请切回原来的列表页，再点「保存选中的标题」。');
      }
      busy = false;
      saveBatch();
    } catch (error) { busy = false; status = error.message; render(); }
  }).catch(() => {});
  let previous = location.pathname;
  setInterval(() => {
    if (previous === location.pathname) return;
    previous = location.pathname;
    host.hidden = !onPage();
    if (!busy) render();
  }, 500);
})();

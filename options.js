import { defaultGateway, defaultModel, gatewaySettings } from './config.js';

const form = document.querySelector('form');
const model = document.querySelector('#model');
const gateway = document.querySelector('#gateway');
const key = document.querySelector('#key');
const inline = document.querySelector('#inline');
const status = document.querySelector('output');
const submit = form.querySelector('button');
model.placeholder = defaultModel;
gateway.placeholder = defaultGateway;
chrome.storage.local.get(['model', 'gateway', 'key', 'inlineImage']).then(config => {
  model.value = config.model?.trim() || defaultModel;
  gateway.value = config.gateway || '';
  key.value = config.key || '';
  inline.checked = Boolean(config.inlineImage);
  submit.disabled = false;
}).catch(() => {
  status.textContent = '无法读取扩展设置。';
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  if (!key.value.trim()) {
    status.textContent = '请输入 API Key。';
    return;
  }
  let target;
  try {
    target = gatewaySettings(gateway.value);
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  const config = {
    model: model.value.trim() || defaultModel,
    gateway: gateway.value.trim() ? target.base : '',
    key: key.value.trim(),
    inlineImage: inline.checked
  };
  submit.disabled = true;
  try {
    if (target.permission !== gatewaySettings(defaultGateway).permission) {
      const granted = await chrome.permissions.request({ origins: [target.permission] });
      if (!granted) {
        status.textContent = '未获得该网关的访问权限，设置未保存。';
        return;
      }
    }
    await chrome.storage.local.set(config);
    model.value = config.model;
    gateway.value = config.gateway;
    status.textContent = '已保存。返回 TikTok 产品发布页即可使用。';
  } catch {
    status.textContent = '无法保存扩展设置。';
  } finally {
    submit.disabled = false;
  }
});

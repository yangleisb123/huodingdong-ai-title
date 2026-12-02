export const defaultModel = 'Xing4.1-Preview';
export const defaultGateway = 'https://tencent.yanglei.icu:8443/v1';

export function gatewaySettings(value) {
  let url;
  try { url = new URL(value?.trim() || defaultGateway); } catch {
    throw new Error('请输入有效的 HTTPS 网关地址。');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('网关地址须使用 HTTPS，且不能包含账号、密码、查询参数或锚点。');
  }
  const base = url.origin + url.pathname.replace(/\/+$/, '');
  return { base, endpoint: base + '/chat/completions', permission: 'https://' + url.hostname + '/*' };
}

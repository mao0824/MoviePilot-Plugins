function unwrapResponse(response) {
  if (response && Object.prototype.hasOwnProperty.call(response, 'success')) {
    if (response.success === false) throw new Error(response.message || '操作失败')
    return response.data
  }
  return response?.data ?? response
}

function describeError(error) {
  const body = error?.response?.data;
  if (body && typeof body === 'object' && body.message) return body.message
  return error?.message || String(error)
}

function fmtBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? v.toFixed(1) : v.toFixed(2)} ${units[i]}`
}

const ISSUE_LABEL = {
  working: '正常',
  unregistered: '未注册',
  timeout: '超时/离线',
  missing_files: '文件丢失',
  error: '汇报错误',
  unknown: '待汇报',
  disabled: '已禁用',
};

const ISSUE_COLOR = {
  working: 'success',
  unregistered: 'error',
  timeout: 'warning',
  missing_files: 'error',
  error: 'warning',
  unknown: 'default',
  disabled: 'default',
};

export { ISSUE_COLOR as I, ISSUE_LABEL as a, describeError as d, fmtBytes as f, unwrapResponse as u };

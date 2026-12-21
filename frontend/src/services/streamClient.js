const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

/**
 * Gửi POST request nhận Server-Sent Events (SSE) theo thời gian thực.
 * Tự động đính kèm JWT token từ localStorage.
 */
export async function streamSsePost(path, body = {}, { onToken, onEvent, signal } = {}) {
  const token = localStorage.getItem('studyai_token');
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    let errMsg = `HTTP ${response.status}`;
    try {
      const json = await response.json();
      errMsg = json.message || errMsg;
    } catch {}
    throw new Error(errMsg);
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    throw new Error('Trình duyệt không hỗ trợ ReadableStream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let finalPayload = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() || '';

    for (const frame of frames) {
      const dataLines = frame
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());
      if (!dataLines.length) continue;

      const raw = dataLines.join('\n');
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }

      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (typeof parsed.token === 'string') {
        fullText += parsed.token;
        onToken?.(parsed.token, fullText);
      }
      onEvent?.(parsed);
      if (parsed.done) {
        finalPayload = parsed;
      }
    }
  }

  return { text: fullText, payload: finalPayload };
}

export default streamSsePost;

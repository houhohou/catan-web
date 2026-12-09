// 멀티플레이 방과 주고받는 통신. 같은 사이트의 /api/ 만 부른다.

// POST 요청. 실패해도 { ok: false, error } 모양으로 돌려준다.
export async function api(path, body = {}, token = null) {
  try {
    const res = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'x-seat-token': token } : {}) },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return data && typeof data === 'object' ? data : { ok: false, error: '서버 응답을 읽을 수 없습니다.' };
  } catch {
    return { ok: false, error: '서버에 연결할 수 없습니다.' };
  }
}

// 실시간 화면 정보를 받는다. 끊기면 스스로 다시 잇는다. 돌려주는 함수를 부르면 멈춘다.
// 자리 토큰은 주소가 아니라 헤더로 보낸다 (주소는 기록에 남기 쉬워서).
export function openStream(code, token, onMessage, onStatus = () => {}) {
  let closed = false;
  let ctl = null;
  let wait = 1000;

  async function run() {
    while (!closed) {
      try {
        ctl = new AbortController();
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/events`, { headers: { 'x-seat-token': token }, signal: ctl.signal });
        if (!res.ok || !res.body) throw new Error('no stream');
        onStatus('online');
        wait = 1000;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const frame = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            if (!frame.startsWith('data: ')) continue; // ': ping' 같은 줄은 넘긴다
            let msg = null;
            try { msg = JSON.parse(frame.slice(6)); } catch { /* 깨진 조각은 버린다 */ }
            if (!msg) continue;
            if (msg.type === 'gone' || msg.type === 'closed') {
              closed = true;
              onStatus(msg.type, msg.error);
              return;
            }
            onMessage(msg);
          }
        }
      } catch {
        /* 아래에서 다시 잇는다 */
      }
      if (closed) return;
      onStatus('offline');
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(8000, wait * 1.6);
    }
  }
  run();
  return () => {
    closed = true;
    ctl?.abort();
  };
}

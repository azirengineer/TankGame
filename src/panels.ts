// Nội dung các tab trong menu.
import { GROUPS, levelOf } from './levels.ts';
import { svgPath } from './blueprint.ts';
import { decorOf } from './decor.ts';
import { FIELDS, MAP_NAMES, decodeRoom, encodeRoom, enemyCount, fieldText } from './room.ts';
import { ITEMS, ITEM_COLOR } from './items.ts';
import { SHAPES, themeOf } from './themes.ts';
import type { Room } from './room.ts';
import type { Game } from './game.ts';
import { MAX_PLAYERS, MODES, MODE_GROUPS, NAME_LENGTH, TEAMS, TEAM_SIZE, isVersus } from './modes.ts';
import type { Mode } from './modes.ts';
import { SERVER_URL } from './online.ts';
import type { Lobby } from './online.ts';
import { COLORS, memberColor } from './render.ts';
import { canFullscreen } from './screen.ts';
import { BUTTONS, applySettings, settings } from './settings.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

/** Một dòng tuỳ chọn: nhãn, nút giảm, giá trị, nút tăng. */
function stepper(label: string, text: () => string, can: (delta: number) => boolean, change: (delta: number) => void) {
  const value = el('output');
  const button = (delta: number) => {
    const b = el('button', { type: 'button', textContent: delta < 0 ? '−' : '+' });
    b.setAttribute('aria-label', `${delta < 0 ? 'Giảm' : 'Tăng'}: ${label}`);
    b.addEventListener('click', () => { if (can(delta)) change(delta); });
    return b;
  };
  const less = button(-1), more = button(1);
  const refresh = () => { value.textContent = text(); less.disabled = !can(-1); more.disabled = !can(1); };
  refresh();
  return { row: el('div', { className: 'row' }, el('span', {}, label), less, value, more), refresh };
}

function extras(map: number) {
  const { mirrors = [], portals, boosts = [], barrels = [] } = levelOf(map);
  const ring = (x: number, y: number, r: number, color: string) => `<circle cx="${x}" cy="${y}" r="${r}" style="stroke:${color}"/>`;
  return mirrors.map(([x, y, half, degrees]) => `<path style="stroke:${COLORS.mirror}" transform="translate(${x} ${y}) rotate(${degrees})" d="M${-half} 0H${half}"/>`).join('')
    + boosts.map(([a, b, c, d]) => `<path style="stroke:${COLORS.boost};stroke-dasharray:.1 .4" d="M${a} ${b}L${c} ${d}"/>`).join('')
    + barrels.map(([x, y]) => ring(x, y, 0.25, COLORS.barrel)).join('')
    + (portals ? ring(portals[0], portals[1], 0.45, COLORS.portal) + ring(portals[2], portals[3], 0.45, COLORS.portal) : '');
}

function mapPreview(map: number, soft: boolean) {
  const level = levelOf(map), { cols, rows, floor, props = [], lamp, water = [], bushes = [] } = level;
  const lines = (kind: 'solid' | 'soft') => level[kind].map(([a, b, c, d]) => `<path class="${kind}" d="M${a} ${b}L${c} ${d}"/>`).join('');
  const theme = themeOf(map);
  const decor = decorOf(map).map(([name, x, y, size]) => `<path transform="translate(${x} ${y}) scale(${size})" stroke-width="${(0.07 * cols) / 17 / size}" d="${SHAPES[name]}"/>`).join('');
  return `<svg class="preview" viewBox="-0.2 -0.2 ${cols + 0.4} ${rows + 0.4}" aria-hidden="true" style="stroke:${theme.wall};stroke-width:${0.14 + (cols - 17) * 0.004}">${floor ? `<path d="M0 0H${cols}V${rows}H0Z" stroke="none" fill="${theme.outside}"/><path fill-rule="evenodd" d="${svgPath(floor)}" fill="${theme.background}"/><path d="${svgPath(props)}" fill="${theme.outside}"/>` : `<path d="M0 0H17V11H0Z" fill="${theme.background}"/>`}<g class="decor" style="stroke:${theme.ink}">${decor}</g>${lines('solid')}${water.length ? `<path d="${svgPath(water)}" stroke="none" fill="${COLORS.water}" opacity=".3"/>` : ''}${bushes.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="none" fill="${COLORS.bush}" opacity=".6"/>`).join('')}${soft ? lines('soft') : ''}${extras(map)}<circle class="beacon" cx="${lamp[0]}" cy="${lamp[1]}" r="${floor ? 0.8 : 0.45}"/></svg>`;
}

/** Lưới các bản đồ có hình xem trước; bấm một ô để chọn. */
export function mapPanel(current: number, pick: (map: number) => void): HTMLElement {
  return el('div', {}, ...GROUPS.flatMap((group) => [el('h2', { className: 'maps-title' }, group.name), el('div', { className: 'maps' }, ...Array.from({ length: group.count }, (_, i) => {
    const map = group.first + i, button = el('button', { type: 'button', innerHTML: mapPreview(map, true) });
    button.append(`${i + 1}. ${MAP_NAMES[map - 1]}`);
    if (map === current) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => pick(map));
    return button;
  }))]));
}

/** Các kiểu chơi, xếp theo hai nhóm: cùng nhau và đấu nhau. */
export function modePanel(current: Mode, pick: (mode: Mode) => void): HTMLElement {
  return el('div', { className: 'modes' }, ...MODE_GROUPS.map((group) => {
    const box = el('div', {}, el('h2', { className: 'maps-title' }, group.name), ...group.modes.map((mode) => {
      const button = el('button', { type: 'button' }, el('b', {}, MODES[mode].name), el('small', {}, MODES[mode].note));
      button.setAttribute('aria-pressed', String(mode === current));
      button.addEventListener('click', () => {
        for (const b of box.parentElement!.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
        pick(mode);
      });
      return button;
    }));
    return box;
  }));
}

export function roomPanel(room: Room, online: { mode: Mode; name: string; join: (code: string) => void; pickMap: () => void }, save: () => void): HTMLElement {
  const preview = el('button', { type: 'button', className: 'pick', title: 'Chọn bản đồ' }), note = el('p', { className: 'note' });
  note.setAttribute('role', 'status');
  preview.addEventListener('click', online.pickMap);
  const code = el('input', { type: 'text', maxLength: 8, autocomplete: 'off', spellcheck: false });
  code.setAttribute('aria-label', 'Mã thiết lập');
  const rows = FIELDS.map((f) => stepper(f.label, () => fieldText(f, room),
    (delta) => {
      const next = { ...room, [f.key]: room[f.key] + delta };
      return next[f.key] >= f.min && next[f.key] <= f.max && enemyCount(next) > 0;
    },
    (delta) => { room[f.key] += delta; note.textContent = ''; refresh(); }));
  const refresh = () => {
    for (const r of rows) r.refresh();
    // Chỉ hiện những tuỳ chọn có tác dụng với kiểu chơi đang chọn.
    const unused: (keyof Room)[] = isVersus(online.mode) ? ['scout', 'gunner', 'brute', 'alive', 'speed', 'beacon'] : online.mode === 'boss' ? ['beacon'] : [];
    FIELDS.forEach((f, i) => { rows[i].row.hidden = unused.includes(f.key); });
    preview.innerHTML = `${mapPreview(room.map, room.soft === 2)}Chọn bản đồ`;
    code.value = encodeRoom(room);
    save();
  };
  const apply = () => {
    const found = decodeRoom(code.value);
    if (!found) { note.textContent = 'Mã thiết lập không đúng. Mã gồm 8 chữ và số.'; return; }
    Object.assign(room, found); refresh();
    note.textContent = 'Đã nhận thiết lập.';
  };
  const copy = async () => {
    code.value = encodeRoom(room);
    try { await navigator.clipboard.writeText(code.value); note.textContent = 'Đã sao chép mã thiết lập.'; }
    catch { code.select(); note.textContent = 'Không tự sao chép được. Hãy giữ vào mã để sao chép.'; }
  };
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(); });
  const copyButton = el('button', { type: 'button', textContent: 'Sao chép' }), useButton = el('button', { type: 'button', textContent: 'Dùng mã' });
  copyButton.addEventListener('click', () => void copy());
  useButton.addEventListener('click', apply);
  const name = nameInput(online.name, (text) => { online.name = text; save(); });
  const friend = el('input', { type: 'text', maxLength: 5, autocomplete: 'off', spellcheck: false });
  friend.setAttribute('aria-label', 'Mã phòng online');
  const joinButton = el('button', { type: 'button', textContent: 'Vào phòng' });
  joinButton.addEventListener('click', () => online.join(friend.value));
  friend.addEventListener('keydown', (e) => { if (e.key === 'Enter') online.join(friend.value); });
  refresh();
  return el('div', {}, el('div', { className: 'code join' }, 'Bạn bè gửi mã phòng?', friend, joinButton),
    el('label', { className: 'code join' }, 'Tên của bạn', name),
    modePanel(online.mode, (mode) => { online.mode = mode; refresh(); }), preview, el('div', { className: 'grid' }, ...rows.map((r) => r.row)),
    el('div', { className: 'code' }, 'Mã thiết lập', code, copyButton, useButton), note);
}

function nameInput(value: string, change: (text: string) => void) {
  const input = el('input', { type: 'text', className: 'name', maxLength: NAME_LENGTH, autocomplete: 'off', spellcheck: false, value, placeholder: 'Nhập tên' });
  input.setAttribute('aria-label', 'Tên của bạn');
  input.addEventListener('change', () => change(input.value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  return input;
}

const TANK = '<svg viewBox="-.6 -.6 1.2 1.2" aria-hidden="true"><path d="M-.4 -.36H-.27V.36H-.4ZM.27 -.36H.4V.36H.27ZM-.27 -.2L-.15 -.3H.15L.27 -.2V.32H-.27ZM0 -.11V-.52"/><circle cy=".04" r=".15"/></svg>';

interface LobbyActions { join(team: number): void; rename(name: string): void; pickMode(): void; pickMap(): void }
/** Phòng chờ: mỗi người một ô, xếp theo đội. Chỉ tạo một lần rồi cập nhật, để không mất chữ đang gõ ở ô tên. */
export function lobbyPanel(name: string, qr: HTMLElement, on: LobbyActions) {
  const teams = el('div', { className: 'teams' });
  const mode = el('button', { type: 'button', className: 'lobby-mode' }), map = el('button', { type: 'button', className: 'lobby-map' });
  mode.addEventListener('click', on.pickMode);
  map.addEventListener('click', on.pickMap);
  const rules = el('p', { className: 'note' });
  const element = el('div', { className: 'lobby' },
    el('div', { className: 'lobby-main' }, teams, el('label', { className: 'code' }, 'Tên của bạn', nameInput(name, on.rename))),
    el('div', { className: 'lobby-side' }, mode, map, rules), qr);

  const slot = (l: Lobby, i: number) => {
    const m = l.members[i], row = el('li', { className: 'slot taken' });
    row.innerHTML = TANK;
    row.style.setProperty('--tank', memberColor(l.mode, i, m.team));
    row.append(el('span', { className: 'slot-name' }, m.name, el('small', {}, [i === l.you ? 'Bạn' : '', i === 0 ? 'Chủ phòng' : m.ready ? 'Sẵn sàng' : 'Đang chờ'].filter(Boolean).join(' · '))));
    if (i === l.you) row.classList.add('me');
    if (i === 0 || m.ready) row.classList.add('ready');
    return row;
  };
  const empty = (l: Lobby, team: number) => {
    const row = el('li', { className: 'slot' });
    if (l.mode === 'team' && l.members[l.you].team !== team) {
      const button = el('button', { type: 'button' }, 'Sang đội này');
      button.setAttribute('aria-label', `Sang ${TEAMS[team].name}`);
      button.addEventListener('click', () => on.join(team));
      row.append(button);
    } else row.append('Đang trống');
    return row;
  };
  const column = (l: Lobby, title: string, seats: number[], size: number, team: number, color = '') => {
    const head = el('h2', {}, title, el('span', {}, `${seats.length}/${size}`));
    head.style.color = color;
    return el('section', {}, head, el('ul', {}, ...seats.map((i) => slot(l, i)), ...Array.from({ length: size - seats.length }, () => empty(l, team))));
  };

  const update = (l: Lobby) => {
    const all = l.members.map((_, i) => i), room = decodeRoom(l.settings)!, host = l.you === 0;
    teams.classList.toggle('versus', l.mode === 'team');
    teams.replaceChildren(...(l.mode === 'team'
      ? TEAMS.map((t, k) => column(l, t.name, all.filter((i) => l.members[i].team === k), TEAM_SIZE, k, t.color))
      : [column(l, isVersus(l.mode) ? 'Các đối thủ' : 'Biệt đội', all, MAX_PLAYERS, 0)]));
    mode.replaceChildren(el('b', {}, MODES[l.mode].name), el('small', {}, host ? 'Chạm để đổi' : MODES[l.mode].note));
    map.innerHTML = mapPreview(room.map, room.soft === 2);
    map.append(MAP_NAMES[room.map - 1]);
    mode.disabled = map.disabled = !host;
    rules.textContent = `Máu ${room.hp} · Tầm đạn ${room.range} ô`;
  };
  return { element, update };
}

/** Bảng điểm cuối trận online. */
export function resultPanel(game: Game, you: number): HTMLElement {
  const order = game.players.map((_, i) => i).sort((a, b) => Number(game.players[b].team === game.winner) - Number(game.players[a].team === game.winner) || game.players[b].kills - game.players[a].kills);
  return el('ul', { className: 'result' }, ...order.map((i) => {
    const p = game.players[i], row = el('li', { innerHTML: TANK });
    row.style.setProperty('--tank', memberColor(game.mode, i, p.team));
    row.append(el('span', { className: 'slot-name' }, `${game.names[i]}${i === you ? ' (bạn)' : ''}`), `Hạ ${p.kills}`);
    return row;
  }));
}

export function settingsPanel(editButtons: () => void): HTMLElement {
  const rows: ReturnType<typeof stepper>[] = [];
  const add = (label: string, text: () => string, can: (d: number) => boolean, change: (d: number) => void) => {
    const s = stepper(label, text, can, (d) => { change(d); applySettings(); s.refresh(); });
    rows.push(s);
  };
  const number = (label: string, key: 'volume' | 'size', min: number, max: number, text: () => string) =>
    add(label, text, (d) => settings[key] + d >= min && settings[key] + d <= max, (d) => { settings[key] += d; });
  const toggle = (label: string, key: 'lefty' | 'shake' | 'trail' | 'fullscreen' | 'follow' | 'stats' | 'peer' | 'aim', off = 'Tắt', on = 'Bật') =>
    add(label, () => (settings[key] ? on : off), (d) => settings[key] !== d > 0, (d) => {
      settings[key] = d > 0;
      // Đổi tay thì lật luôn các nút đã tự đặt.
      if (key === 'lefty') for (const id of BUTTONS) { const spot = settings[id]; if (spot) settings[id] = [1 - spot[0], spot[1]]; }
    });
  number('Âm lượng', 'volume', 0, 10, () => (settings.volume ? `${settings.volume * 10}%` : 'Tắt'));
  number('Cỡ nút bắn', 'size', 1, 6, () => `${70 + settings.size * 10}%`);
  toggle('Cần điều khiển', 'lefty', 'Bên trái', 'Bên phải');
  toggle('Kéo nút bắn để ngắm', 'aim');
  toggle('Góc nhìn', 'follow', 'Toàn sân', 'Theo xe');
  if (canFullscreen) toggle('Toàn màn hình khi chơi', 'fullscreen');
  toggle('Rung màn hình', 'shake');
  toggle('Dư ảnh của đạn', 'trail');
  toggle('Hiện FPS và ping', 'stats');
  if (SERVER_URL) toggle('Phòng online chạy trên', 'peer', 'Máy chủ', 'Máy bạn');
  const edit = el('button', { type: 'button', textContent: 'Kéo thả để chỉnh' });
  edit.addEventListener('click', editButtons);
  return el('div', { className: 'grid' }, el('div', { className: 'row' }, el('span', {}, 'Vị trí nút bắn'), edit), ...rows.map((r) => r.row));
}

export function guidePanel(): HTMLElement {
  const panel = el('div', { className: 'guide grid' });
  panel.innerHTML = `
    <section><h2>Mục tiêu</h2><ul>
      <li>Bảo vệ ngọn đèn ở giữa sân và bắn hạ hết xe tăng địch.</li>
      <li>Thua khi đèn tắt hoặc xe của bạn hết máu.</li>
      <li>Qua mỗi màn, bạn được chọn một nâng cấp.</li>
      <li>Nút Chọn bản đồ: chơi từ bất kỳ bản đồ nào. Bản đồ lớn có nhà, hành lang và nhiều lối vào; sân nhỏ thì đánh nhanh.</li>
      <li>Khối tô sẫm là nhà: xe và đạn không qua được.</li>
      <li>Bản đồ nhỏ: mũi tên là bạn, chấm là xe khác, vòng tròn là ngọn đèn.</li></ul></section>
    <section><h2>Điều khiển cảm ứng</h2><ul>
      <li>Nòng súng chỉ ngay theo cần, thân xe xoay theo sau và có quán tính: thả cần thì xe trôi thêm một chút, bẻ hướng gấp khi chạy nhanh thì xe trượt ngang và để lại vệt bánh.</li>
      <li>Đẩy nhẹ cần: chỉ quay súng để ngắm, xe đứng yên.</li>
      <li>Kéo cần ra phía sau: xe chạy lùi, súng quay lại phía sau.</li>
      <li>Đẩy cần càng xa, xe chạy càng nhanh.</li>
      <li>Giữ nút Bắn để bắn liên tục. Giữ rồi kéo: súng xoay theo hướng kéo, xe vẫn chạy theo cần. Thả ra thì súng giữ hướng đó một giây.</li>
      <li>Nút bốn góc ở trên bên phải: bật hoặc thoát toàn màn hình.</li>
      <li>Đổi chỗ các nút: tab Cài đặt, mục Vị trí nút bắn.</li></ul></section>
    <section><h2>Bàn phím và chuột</h2><ul>
      <li>WASD hoặc mũi tên: chạy. Giữ Shift: chỉ quay súng.</li>
      <li>Đưa chuột trên sân: súng chỉ theo chuột. Bấm giữ chuột trái: bắn. Chỉ dùng bàn phím thì tắt mục Kéo nút bắn để ngắm.</li>
      <li>Space: bắn. E: phát xung. Esc: tạm dừng.</li></ul></section>
    <section><h2>Đạn và tường</h2><ul>
      <li>Tường nét liền: đạn dội lại, góc ra bằng góc vào.</li>
      <li><span style="color:#0b7d72">Tường gạch</span>: xếp nhiều lớp, mỗi phát vỡ một hai viên ở lớp ngoài. Địch cũng phá được. Đạn nặng phá sâu hơn.</li>
      <li>Nét mờ trên nền chỉ là trang trí: xe và đạn đều đi qua.</li>
      <li>Đạn dội không làm hại bên đã bắn ra nó.</li></ul></section>
    <section><h2>Vật thể trên sân</h2><ul>
      <li><span style="color:${COLORS.mirror}">Gương xoay</span>: xe đi qua được, đạn thì dội lại.</li>
      <li><span style="color:${COLORS.portal}">Cổng dịch chuyển</span>: đưa xe của bạn và đạn sang cổng kia. Xe địch không dùng được.</li>
      <li><span style="color:${COLORS.barrel}">Bình nổ</span>: trúng đạn thì nổ, trúng cả bạn nếu đứng gần. 12 giây sau có lại.</li>
      <li>Dải mũi tên: xe nào chạy lên cũng nhanh hơn.</li>
      <li><span style="color:${COLORS.water}">Sông</span>: xe lội qua thì chậm lại, đạn vẫn bay bình thường.</li>
      <li><span style="color:${COLORS.bush}">Vùng cỏ</span>: trốn vào thì xe địch ở xa không thấy bạn, nhưng vừa bắn xong sẽ lộ vị trí. Xe địch trong cỏ cũng khó thấy.</li></ul></section>
    <section><h2>Vật phẩm</h2><ul class="items">
      ${Object.values(ITEMS).map((i) => `<li><svg viewBox="-.34 -.34 .68 .68" style="stroke:${ITEM_COLOR}" aria-hidden="true"><path d="M-.3 -.3H.3V.3H-.3Z${i.icon}"/></svg><span><b>${i.name}</b>: ${i.note}.</span></li>`).join('')}</ul>
      <p>Xe địch bị hạ có thể để lại hộp vuông xanh lá. Chạy xe tới để nhặt trước khi hộp biến mất sau 12 giây. Xe hạng nặng luôn để lại vật phẩm, trừ xe cuối cùng của màn. Trong trận đối kháng, xe của người chơi bị hạ cũng để lại vật phẩm.</p></section>
    <section><h2>Xe địch</h2><ul>
      <li><span style="color:#b8307f">Trinh sát</span>: nhanh, 1 máu.</li>
      <li><span style="color:#5a4bd0">Pháo thủ</span>: bắn nhanh, 2 máu.</li>
      <li><span style="color:#c5361d">Hạng nặng</span>: chậm, 5 máu.</li></ul></section>
    <section><h2>Chơi online</h2><ul>
      <li>Tab Tạo phòng: chọn kiểu chơi, bấm Tạo phòng online rồi cho bạn bè quét mã QR hoặc gửi mã 5 ký tự. Tối đa 6 người.</li>
      <li>Không có máy chủ thì phòng chạy ngay trên máy của chủ phòng (mã bắt đầu bằng P). Khi đó chủ phòng tắt màn hình, chuyển app hoặc thoát thì cả phòng dừng; cần Internet để tìm thấy nhau và nên vào cùng Wi-Fi.</li>
      <li>Phòng chờ cho thấy ai đã vào và ai đã sẵn sàng. Chủ phòng đổi được kiểu chơi và bản đồ ngay tại đó.</li>
      <li><span style="color:${COLORS.boss}">Săn boss</span>: cùng hạ một con boss, càng đông người boss càng nhiều máu. Vòng tròn co lại quanh boss là nó sắp toả đạn ra mọi hướng. Còn nửa máu thì boss bắn nhanh hơn và gọi thêm lính.</li>
      <li>Giữ đèn: cùng bảo vệ ngọn đèn. Ở hai kiểu này, bị hạ thì 8 giây sau hồi sinh, miễn là còn đồng đội.</li>
      <li>Chia đội: chạm ô trống để đổi đội. Hạ đối thủ được 1 điểm, bị hạ thì 3 giây sau hồi sinh. Đội đông nhất có mấy người thì cần 5 lần chừng đó điểm.</li>
      <li>Sinh tồn: mỗi người một mạng, người sống cuối cùng thắng.</li>
      <li>Khi đấu nhau, bạn chỉ thấy vùng sáng quanh xe mình và đồng đội; tường và gạch che tầm nhìn. Đối thủ trốn trong cỏ thì phải tới sát mới thấy, trừ khi họ vừa bắn.</li>
      <li>Dòng nhỏ dưới cùng: FPS là số hình vẽ mỗi giây, càng cao càng mượt. Ping là độ trễ tới máy chủ, càng thấp càng tốt. Chữ đỏ là đang chậm.</li></ul></section>
    <section><h2>Xung sáng</h2><ul>
      <li>Hạ đủ 5 xe để nạp đầy nút xung.</li>
      <li>Xung làm choáng và trừ máu địch ở gần, đồng thời xoá đạn địch.</li></ul></section>`;
  return panel;
}

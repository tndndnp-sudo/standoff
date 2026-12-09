(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  if (window.Capacitor?.isNativePlatform?.()) document.body.classList.add('native');
  const resultEl = $('#result');
  const expressionEl = $('#expression');
  const categoryInfo = {
    note: { title: 'Заметка', heading: 'Новая заметка', icon: '✎', tone: 'note' },
    goal: { title: 'Цель', heading: 'Новая цель', icon: '◎', tone: 'goal' },
    task: { title: 'Задача', heading: 'Новая задача', icon: '✓', tone: 'task' },
    problem: { title: 'Проблема', heading: 'Новая проблема', icon: '◇', tone: 'problem' }
  };
  const units = {
    'Длина': [['Метр', 1], ['Километр', 1000], ['Сантиметр', .01], ['Миллиметр', .001], ['Миля', 1609.344], ['Фут', .3048]],
    'Масса': [['Килограмм', 1], ['Грамм', .001], ['Фунт', .45359237], ['Унция', .0283495]],
    'Температура': [['Цельсий', 'c'], ['Фаренгейт', 'f'], ['Кельвин', 'k']],
    'Площадь': [['Квадратный метр', 1], ['Квадратный километр', 1e6], ['Гектар', 10000], ['Акр', 4046.856]],
    'Объём': [['Литр', 1], ['Миллилитр', .001], ['Галлон', 3.78541]]
  };
  let expression = '';
  let shown = '0';
  let justEvaluated = false;
  let secretReady = false;
  let history = load('calculator-history', []);
  let saved = load('private-calculator-entries', []);
  let activeCategory = 'note';
  let activeUnitCategory = 'Длина';
  let selectedFrom = 0;
  let selectedTo = 2;
  let toastTimer;

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function persist() {
    localStorage.setItem('private-calculator-entries', JSON.stringify(saved));
    localStorage.setItem('calculator-history', JSON.stringify(history.slice(0, 30)));
  }
  function formatNumber(value) {
    if (!Number.isFinite(value)) return 'Ошибка';
    if (Math.abs(value) < 1e-12) value = 0;
    const rounded = Number.parseFloat(value.toPrecision(10));
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 9, useGrouping: true }).format(rounded).replace(/\u00a0/g, '\u202f');
  }
  function prettify(source) {
    return source.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\./g, ',');
  }
  function updateDisplay() {
    expressionEl.textContent = justEvaluated && expression ? prettify(expression) : (expression ? prettify(expression) : '');
    resultEl.textContent = shown;
    const len = shown.length;
    resultEl.style.fontSize = len > 14 ? 'clamp(22px, 6vw, 31px)' : len > 10 ? 'clamp(26px, 7vw, 36px)' : '';
    const clear = $$('[data-action="clear"]')[0];
    if (clear) clear.textContent = expression ? 'C' : 'AC';
  }
  function currentLiteral() {
    const match = expression.match(/(?:^|[+*/−×÷])(-?\d+(?:\.\d*)?)$/);
    return match ? match[1] : '';
  }
  function appendDigit(digit) {
    if (justEvaluated) {
      if (!secretReady) { expression = ''; shown = '0'; }
      justEvaluated = false;
    }
    const literal = currentLiteral();
    if ((literal === '0' || literal === '-0') && digit === '0') return;
    if (literal === '0') expression = expression.slice(0, -1) + digit;
    else expression += digit;
    shown = currentLiteral() || digit;
    updateDisplay();
    if (secretReady && expression.endsWith('+2010')) {
      openSecret();
    }
  }
  function appendDecimal() {
    if (justEvaluated && !secretReady) { expression = ''; shown = '0'; justEvaluated = false; }
    if (justEvaluated) justEvaluated = false;
    if (!expression || /[+*/×÷−-]$/.test(expression)) expression += '0.';
    else if (!currentLiteral().includes('.')) expression += '.';
    shown = currentLiteral() || '0';
    updateDisplay();
  }
  function appendOperator(operator) {
    if (operator === '-' && (!expression || /[+*/×÷−-]$/.test(expression))) {
      expression += '-'; shown = '-'; justEvaluated = false; updateDisplay(); return;
    }
    if (!expression) {
      if (operator === '+') return;
      expression = shown.replace(/[\s\u202f]/g, '').replace(',', '.');
    } else if (justEvaluated) {
      expression = shown.replace(/[\s\u202f]/g, '').replace(',', '.');
      justEvaluated = false;
    }
    if (/[+*/×÷−-]$/.test(expression)) expression = expression.slice(0, -1) + operator;
    else expression += operator;
    shown = formatNumber(Number(expression.match(/(?:^|[+*/×÷−-])(-?\d+(?:\.\d*)?)$/)?.[1] || shown.replace(/[\s\u202f]/g, '').replace(',', '.')));
    updateDisplay();
  }
  function parseExpression(text) {
    const input = text.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/\s/g, '');
    let pos = 0;
    function number() {
      if (input[pos] === '+') { pos++; return number(); }
      if (input[pos] === '-') { pos++; return -number(); }
      const start = pos;
      while (/[0-9.]/.test(input[pos] || '') && pos < input.length) pos++;
      if (start === pos) throw new Error('number expected');
      const n = Number(input.slice(start, pos));
      if (!Number.isFinite(n)) throw new Error('invalid number');
      if (input[pos] === '%') { pos++; return n / 100; }
      return n;
    }
    function term() {
      let value = number();
      while (input[pos] === '*' || input[pos] === '/') {
        const op = input[pos++], rhs = number();
        value = op === '*' ? value * rhs : value / rhs;
      }
      return value;
    }
    function sum() {
      let value = term();
      while (input[pos] === '+' || input[pos] === '-') {
        const op = input[pos++], rhs = term();
        value = op === '+' ? value + rhs : value - rhs;
      }
      return value;
    }
    const value = sum();
    if (pos !== input.length || !input.length) throw new Error('invalid expression');
    return value;
  }
  function doEquals() {
    if (!expression || /[+*/×÷−-]$/.test(expression)) return;
    const original = expression;
    try {
      const value = parseExpression(expression);
      const secretPattern = /^16\s*[×*]\s*-?\d+(?:[.,]\d+)?\s*\+\s*10$/;
      secretReady = secretPattern.test(original);
      const answer = formatNumber(value);
      history.unshift({ expression: prettify(original), result: answer, timestamp: Date.now() });
      history = history.slice(0, 30);
      persist();
      expression = original;
      shown = answer;
      justEvaluated = true;
      updateDisplay();
    } catch {
      shown = 'Ошибка'; justEvaluated = true; updateDisplay();
      setTimeout(() => { if (shown === 'Ошибка') { shown = '0'; expression = ''; justEvaluated = false; updateDisplay(); } }, 1200);
    }
  }
  function clear() {
    if (expression && !justEvaluated) { expression = ''; shown = '0'; secretReady = false; }
    else { expression = ''; shown = '0'; secretReady = false; justEvaluated = false; }
    updateDisplay();
  }
  function backspace() {
    if (justEvaluated) { expression = ''; shown = '0'; justEvaluated = false; secretReady = false; updateDisplay(); return; }
    expression = expression.slice(0, -1);
    shown = currentLiteral() || '0';
    updateDisplay();
  }
  function toggleSign() {
    if (justEvaluated && !secretReady) { shown = String(-Number(shown.replace(/[\s\u202f]/g, '').replace(',', '.'))); expression = shown; justEvaluated = false; updateDisplay(); return; }
    const match = expression.match(/(-?\d+(?:\.\d*)?)$/);
    if (!match) { appendDigit('0'); return; }
    const start = match.index;
    const value = match[1].startsWith('-') ? match[1].slice(1) : '-' + match[1];
    expression = expression.slice(0, start) + value;
    shown = value; updateDisplay();
  }
  function percentage() {
    const match = expression.match(/(-?\d+(?:\.\d*)?)$/);
    if (!match) return;
    const start = match.index, value = String(Number(match[1]) / 100);
    expression = expression.slice(0, start) + value;
    shown = formatNumber(Number(value)); updateDisplay();
  }
  function handleKey(button) {
    const action = button.dataset.action, value = button.dataset.value;
    if (value && /^\d$/.test(value)) return appendDigit(value);
    if (value && ['+','−','×','÷'].includes(value)) return appendOperator(value);
    if (action === 'decimal') return appendDecimal();
    if (action === 'equals') return doEquals();
    if (action === 'clear') return clear();
    if (action === 'sign') return toggleSign();
    if (action === 'percent') return percentage();
    if (action === 'backspace') return backspace();
    if (action === 'history') return openHistory();
  }
  $$('.key').forEach(button => button.addEventListener('click', () => handleKey(button)));
  document.addEventListener('keydown', (event) => {
    if (event.key >= '0' && event.key <= '9') appendDigit(event.key);
    else if (event.key === '.') appendDecimal();
    else if (event.key === '+') appendOperator('+');
    else if (event.key === '-') appendOperator('−');
    else if (event.key === '*') appendOperator('×');
    else if (event.key === '/') appendOperator('÷');
    else if (event.key === 'Enter' || event.key === '=') doEquals();
    else if (event.key === 'Escape') closeOverlays();
    else if (event.key === 'Backspace') { expression = expression.slice(0,-1); shown = currentLiteral() || '0'; updateDisplay(); }
  });

  function openSecret() {
    secretReady = false;
    $('#modal-overlay').classList.remove('hidden');
    $('#category-grid').classList.remove('hidden');
    $('#editor').classList.add('hidden');
    $('#saved-list').classList.add('hidden');
    $('#privacy-note').classList.remove('hidden');
    $('#modal-title').textContent = 'Что записать?';
    $('#modal-eyebrow').textContent = 'ВАШЕ ПРОСТРАНСТВО';
    $('#entry-title').value = ''; $('#entry-body').value = '';
    if (navigator.vibrate) navigator.vibrate(25);
  }
  function closeOverlays() { $('#modal-overlay').classList.add('hidden'); $('#history-layer').classList.add('hidden'); }
  $('#modal-close').addEventListener('click', closeOverlays);
  $('#modal-overlay').addEventListener('click', (event) => { if (event.target === $('#modal-overlay')) closeOverlays(); });
  $$('.category-card').forEach(card => card.addEventListener('click', () => selectCategory(card.dataset.category)));
  $('#editor-back').addEventListener('click', () => {
    $('#category-grid').classList.remove('hidden'); $('#editor').classList.add('hidden');
    $('#modal-title').textContent = 'Что записать?'; $('#modal-eyebrow').textContent = 'ВАШЕ ПРОСТРАНСТВО';
    $('#saved-list').classList.add('hidden'); $('#privacy-note').classList.remove('hidden');
  });
  function selectCategory(category) {
    activeCategory = category;
    const info = categoryInfo[category];
    $('#category-grid').classList.add('hidden'); $('#editor').classList.remove('hidden');
    $('#modal-title').textContent = info.title; $('#modal-eyebrow').textContent = 'НОВАЯ ЗАПИСЬ';
    $('#editor-title').textContent = info.heading; $('#editor-kicker').textContent = info.title.toLocaleUpperCase('ru-RU');
    $('#editor-icon').textContent = info.icon; $('#editor-icon').className = `editor-icon ${info.tone}`;
    $('#entry-title').placeholder = category === 'goal' ? 'Например, выучить язык' : category === 'task' ? 'Например, позвонить врачу' : category === 'problem' ? 'Что хочется решить?' : 'Напишите коротко';
    $('#entry-body').placeholder = category === 'goal' ? 'Почему это важно и с чего начать?' : category === 'task' ? 'Добавьте детали, которые помогут не забыть' : category === 'problem' ? 'Опишите ситуацию и возможный следующий шаг' : 'Добавьте подробности…';
    $('#task-options').classList.toggle('hidden', category !== 'task');
    $('#entry-title').value = ''; $('#entry-body').value = ''; $('#task-done').checked = false;
    $('#saved-list').classList.remove('hidden'); $('#privacy-note').classList.add('hidden'); renderEntries();
    setTimeout(() => $('#entry-title').focus({ preventScroll: true }), 180);
  }
  $('#entry-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const title = $('#entry-title').value.trim();
    const body = $('#entry-body').value.trim();
    if (!title && !body) { $('#entry-title').focus(); showToast('Добавьте название или описание'); return; }
    saved.unshift({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), category: activeCategory, title: title || categoryInfo[activeCategory].title, body, done: activeCategory === 'task' && $('#task-done').checked, createdAt: Date.now() });
    persist(); renderEntries();
    $('#entry-title').value = ''; $('#entry-body').value = ''; $('#task-done').checked = false;
    showToast('Сохранено');
  });
  function renderEntries() {
    const entries = saved.filter(item => item.category === activeCategory);
    const holder = $('#entries'); holder.replaceChildren();
    if (!entries.length) { holder.innerHTML = '<div class="no-entries">Пока пусто — добавьте первую запись.</div>'; return; }
    entries.forEach(item => {
      const row = document.createElement('div'); row.className = 'entry-card';
      const mark = document.createElement('span'); mark.className = 'entry-mark'; mark.textContent = item.done ? '✓' : categoryInfo[item.category].icon;
      const copy = document.createElement('div'); copy.className = 'entry-copy';
      const title = document.createElement('strong'); title.textContent = item.title;
      const body = document.createElement('p'); body.textContent = item.body || (item.done ? 'Выполнено' : '');
      const date = document.createElement('div'); date.className = 'entry-date'; date.textContent = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(item.createdAt);
      copy.append(title); if (item.body || item.done) copy.append(body); copy.append(date);
      const del = document.createElement('button'); del.type = 'button'; del.className = 'delete-entry'; del.textContent = '×'; del.setAttribute('aria-label','Удалить запись');
      del.addEventListener('click', () => { saved = saved.filter(entry => entry.id !== item.id); persist(); renderEntries(); });
      row.append(mark, copy, del); holder.append(row);
    });
  }
  $('#clear-entries').addEventListener('click', () => {
    if (!saved.some(item => item.category === activeCategory)) return;
    saved = saved.filter(item => item.category !== activeCategory); persist(); renderEntries(); showToast('Раздел очищен');
  });
  function showToast(message) {
    const toast = $('#toast'); toast.textContent = message; toast.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.add('hidden'), 1900);
  }

  function openHistory() {
    renderHistory(); $('#history-layer').classList.remove('hidden');
  }
  $('#history-open').addEventListener('click', openHistory);
  $('#history-close').addEventListener('click', () => $('#history-layer').classList.add('hidden'));
  $('#history-layer').addEventListener('click', event => { if (event.target === $('#history-layer')) $('#history-layer').classList.add('hidden'); });
  function renderHistory() {
    $('#history-list').replaceChildren(); $('#empty-history').classList.toggle('hidden', history.length > 0);
    history.forEach(item => {
      const row = document.createElement('div'); row.className = 'history-item';
      const exp = document.createElement('div'); exp.textContent = item.expression;
      const val = document.createElement('div'); val.textContent = item.result;
      row.append(exp,val); row.addEventListener('click', () => { expression = item.result.replace(/[\s\u202f]/g,'').replace(',', '.'); shown = item.result; justEvaluated = true; updateDisplay(); $('#history-layer').classList.add('hidden'); });
      $('#history-list').append(row);
    });
  }

  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    $$('.tab').forEach(item => item.classList.toggle('active', item === tab));
    $('#calculator-view').classList.toggle('hidden', tab.dataset.tab !== 'calculator');
    $('#converter-view').classList.toggle('hidden', tab.dataset.tab !== 'converter');
  }));
  $('#more-open').addEventListener('click', () => { $$('.tab').find(tab => tab.dataset.tab === 'converter').click(); });
  function renderUnits() {
    const list = units[activeUnitCategory];
    $('#conversion-row').innerHTML = `<span>${activeUnitCategory}</span><span>⌄</span>`;
    $('#unit-list').replaceChildren();
    list.forEach(([name], index) => {
      const button = document.createElement('button'); button.className = 'unit-choice';
      button.textContent = `${name} ${index === selectedFrom ? '· Из' : index === selectedTo ? '· В' : ''}`;
      button.classList.toggle('selected', index === selectedFrom || index === selectedTo);
      button.addEventListener('click', () => {
        if (selectedFrom === selectedTo) selectedTo = (index + 1) % list.length;
        if (index === selectedFrom) selectedFrom = (selectedFrom + 1) % list.length;
        else if (index === selectedTo) selectedTo = (selectedTo + 1) % list.length;
        else if (document.activeElement === $('#convert-from')) selectedFrom = index;
        else selectedTo = index;
        renderUnits(); convert();
      });
      $('#unit-list').append(button);
    });
    convert();
  }
  $('#conversion-row').addEventListener('click', () => {
    const names = Object.keys(units), index = names.indexOf(activeUnitCategory);
    activeUnitCategory = names[(index + 1) % names.length]; selectedFrom = 0; selectedTo = Math.min(1, units[activeUnitCategory].length - 1); renderUnits();
  });
  function convert() {
    const raw = Number($('#convert-from').value.replace(',', '.'));
    if (!Number.isFinite(raw)) { $('#convert-to').value = ''; return; }
    const list = units[activeUnitCategory], from = list[selectedFrom][1], to = list[selectedTo][1];
    let val;
    if (activeUnitCategory === 'Температура') {
      const c = from === 'c' ? raw : from === 'f' ? (raw - 32) * 5/9 : raw - 273.15;
      val = to === 'c' ? c : to === 'f' ? c * 9/5 + 32 : c + 273.15;
    } else val = raw * from / to;
    $('#convert-to').value = formatNumber(val);
  }
  $('#convert-from').addEventListener('input', convert);
  $('#swap-units').addEventListener('click', () => { [selectedFrom, selectedTo] = [selectedTo, selectedFrom]; renderUnits(); });
  renderUnits(); updateDisplay();
  const now = new Date(); $('#status-time').textContent = new Intl.DateTimeFormat('ru-RU', { hour:'2-digit', minute:'2-digit', hour12:false }).format(now);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();

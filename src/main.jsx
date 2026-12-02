import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Moon, Sun, History, Delete, Copy, Check, Sparkles, Command, X } from 'lucide-react';
import './styles.css';

const initial = { expression: '0', result: '0', justEvaluated: false, error: false };
const operators = ['÷', '×', '−', '+'];

function formatNumber(value) {
  if (!Number.isFinite(value)) return 'Error';
  if (Object.is(value, -0)) value = 0;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 }).format(value);
}

function tokenize(expression) {
  const normalized = expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '');
  const tokens = normalized.match(/(?:\d+\.?\d*|\.\d+)|[+\-*/()%]/g) || [];
  if (tokens.join('') !== normalized.replace(/\s/g, '')) throw new Error('Invalid expression');
  return tokens;
}

function evaluateExpression(expression) {
  const tokens = tokenize(expression);
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];

  function primary() {
    const token = take();
    if (token === '+') return primary();
    if (token === '-') return -primary();
    if (token === '(') {
      const value = addSub();
      if (take() !== ')') throw new Error('Missing closing parenthesis');
      return value;
    }
    if (token === undefined || !/^((\d+\.?\d*)|(\.\d+))$/.test(token)) throw new Error('Incomplete expression');
    return Number(token);
  }
  function percent() {
    let value = primary();
    while (peek() === '%') { take(); value /= 100; }
    return value;
  }
  function mulDiv() {
    let value = percent();
    while (peek() === '*' || peek() === '/') {
      const op = take(); const rhs = percent();
      if (op === '/' && rhs === 0) throw new Error('Cannot divide by zero');
      value = op === '*' ? value * rhs : value / rhs;
    }
    return value;
  }
  function addSub() {
    let value = mulDiv();
    while (peek() === '+' || peek() === '-') {
      const op = take(); const rhs = mulDiv();
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }
  const result = addSub();
  if (index !== tokens.length) throw new Error('Invalid expression');
  return result;
}

function App() {
  const [calc, setCalc] = useState(initial);
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nova-history') || '[]'); } catch { return []; }
  });
  const [dark, setDark] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [copied, setCopied] = useState(false);

  const liveResult = useMemo(() => {
    if (!calc.expression || calc.expression === '0') return '0';
    try { return formatNumber(evaluateExpression(calc.expression)); } catch { return ''; }
  }, [calc.expression]);

  const updateExpression = useCallback((next, justEvaluated = false) => {
    setCalc({ expression: next || '0', result: '0', justEvaluated, error: false });
  }, []);

  const press = useCallback((value) => {
    setCalc(current => {
      let expr = current.expression;
      if (value === 'AC') return initial;
      if (value === '⌫') {
        if (current.justEvaluated || current.error) return initial;
        return { ...current, expression: expr.length > 1 ? expr.slice(0, -1) : '0' };
      }
      if (value === '=') {
        try {
          const number = evaluateExpression(expr);
          const result = formatNumber(number);
          const entry = { expression: expr, result, timestamp: Date.now() };
          setHistory(old => {
            const next = [entry, ...old].slice(0, 12);
            localStorage.setItem('nova-history', JSON.stringify(next));
            return next;
          });
          return { expression: result, result, justEvaluated: true, error: result === 'Error' };
        } catch (error) {
          return { ...current, result: error.message, error: true };
        }
      }
      if (value === '±') {
        if (current.justEvaluated) expr = current.expression;
        const parts = expr.match(/(.*?)(\d+\.?\d*|\.\d+)$/);
        if (!parts) return current;
        const number = parts[2];
        const toggled = number.startsWith('-') ? number.slice(1) : `-${number}`;
        return { ...current, expression: parts[1] + toggled, justEvaluated: false, error: false };
      }
      if (value === '%') {
        const match = expr.match(/(\d+\.?\d*|\.\d+)$/);
        if (!match) return current;
        const n = Number(match[0]) / 100;
        return { ...current, expression: expr.slice(0, -match[0].length) + String(n), justEvaluated: false, error: false };
      }
      if (value === '.') {
        const currentNumber = expr.split(/[+−×÷()]/).pop();
        if (currentNumber.includes('.')) return current;
        if (current.justEvaluated) expr = '0';
        const next = /[+−×÷(]$/.test(expr) ? `${expr}0.` : `${expr === '0' ? '' : expr}.`;
        return { ...current, expression: next || '0.', justEvaluated: false, error: false };
      }
      if (operators.includes(value)) {
        if (current.justEvaluated) expr = current.expression;
        if (/[+−×÷]$/.test(expr)) expr = expr.slice(0, -1);
        if (expr === '0' && value !== '−') return current;
        return { ...current, expression: expr + value, justEvaluated: false, error: false };
      }
      if (/^\d$/.test(value)) {
        if (current.justEvaluated || current.error) expr = '0';
        const next = expr === '0' ? value : expr + value;
        return { ...current, expression: next, justEvaluated: false, error: false };
      }
      if (value === '(') {
        const next = expr === '0' ? '(' : /[\d)]$/.test(expr) ? `${expr}×(` : `${expr}(`;
        return { ...current, expression: next, justEvaluated: false, error: false };
      }
      if (value === ')') {
        if ((expr.match(/\(/g) || []).length <= (expr.match(/\)/g) || []).length || /[+−×÷(]$/.test(expr)) return current;
        return { ...current, expression: expr + ')', justEvaluated: false, error: false };
      }
      return current;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const { key } = event;
      if (/^\d$/.test(key)) press(key);
      else if (key === '.') press('.');
      else if (key === '+') press('+');
      else if (key === '-') press('−');
      else if (key === '*') press('×');
      else if (key === '/') { event.preventDefault(); press('÷'); }
      else if (key === 'Enter' || key === '=') { event.preventDefault(); press('='); }
      else if (key === 'Backspace') press('⌫');
      else if (key === 'Escape') press('AC');
      else if (key === '%') press('%');
      else if (key === '(' || key === ')') press(key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [press]);

  const copyResult = async () => {
    const value = calc.justEvaluated ? calc.expression : liveResult;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value.replace(/,/g, ''));
      setCopied(true); setTimeout(() => setCopied(false), 1400);
    } catch { /* Clipboard access may be unavailable in insecure contexts. */ }
  };

  const clearHistory = () => { setHistory([]); localStorage.removeItem('nova-history'); };
  const restoreHistory = (entry) => { updateExpression(entry.expression); setShowHistory(false); };

  const buttons = [
    { label: 'AC', type: 'utility' }, { label: '±', type: 'utility' }, { label: '%', type: 'utility' }, { label: '÷', type: 'operator' },
    { label: '7' }, { label: '8' }, { label: '9' }, { label: '×', type: 'operator' },
    { label: '4' }, { label: '5' }, { label: '6' }, { label: '−', type: 'operator' },
    { label: '1' }, { label: '2' }, { label: '3' }, { label: '+', type: 'operator' },
    { label: '(', type: 'utility' }, { label: '0' }, { label: '.', type: 'utility' }, { label: ')', type: 'utility' },
  ];

  return (
    <main className={dark ? 'app dark' : 'app light'}>
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Nova Calculator home">
          <span className="brand-mark"><Sparkles size={17} strokeWidth={2.4} /></span>
          <span>NOVA<span className="brand-muted"> / CALCULATOR</span></span>
        </a>
        <div className="top-actions">
          <button className="icon-button history-toggle" onClick={() => setShowHistory(v => !v)} aria-label="Toggle calculation history"><History size={17} /><span>History</span></button>
          <button className="icon-button theme-toggle" onClick={() => setDark(v => !v)} aria-label="Toggle theme">{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        </div>
      </header>

      <section className="workspace" id="home">
        <div className="intro">
          <div className="eyebrow"><span className="status-dot" /> PRECISION, SIMPLIFIED</div>
          <h1>Numbers, <span>in harmony.</span></h1>
          <p>A thoughtfully designed space for everyday calculations.</p>
        </div>

        <div className="calculator-layout">
          <section className="calculator-card" aria-label="Calculator">
            <div className="card-topline"><span className="window-dots"><i /><i /><i /></span><span className="card-label">STANDARD MODE</span><span className="version">01 / 01</span></div>
            <div className="display">
              <div className="expression" aria-live="polite">{calc.expression}</div>
              <div className="result-row"><span className="result-equals">=</span><span className={`result-value ${calc.error ? 'result-error' : ''}`}>{calc.justEvaluated ? calc.result : (liveResult || ' ')}</span><button className="copy-button" onClick={copyResult} aria-label="Copy current result">{copied ? <Check size={15} /> : <Copy size={15} />}</button></div>
            </div>
            <div className="keypad">
              {buttons.map((button) => <button key={button.label} onClick={() => press(button.label)} className={`key ${button.type || ''} ${button.label === '0' ? 'zero-key' : ''}`} aria-label={button.label === '⌫' ? 'Backspace' : button.label}>{button.label}</button>)}
              <button className="key backspace" onClick={() => press('⌫')} aria-label="Backspace"><Delete size={18} /></button>
              <button className="key equals-key" onClick={() => press('=')} aria-label="Calculate">=</button>
            </div>
            <div className="card-footer"><span><Command size={13} /> Keyboard supported</span><span>LOCAL CALCULATION</span></div>
          </section>

          <aside className={`history-panel ${showHistory ? 'history-open' : ''}`}>
            <div className="history-heading"><div><span className="panel-kicker">YOUR WORKSPACE</span><h2>Recent activity</h2></div><button className="close-history" onClick={() => setShowHistory(false)} aria-label="Close history"><X size={16} /></button></div>
            {history.length ? <><div className="history-list">{history.map((item, index) => <button className="history-item" key={`${item.timestamp}-${index}`} onClick={() => restoreHistory(item)}><span className="history-expression">{item.expression}</span><span className="history-result">{item.result}</span></button>)}</div><button className="clear-history" onClick={clearHistory}>Clear history</button></> : <div className="empty-history"><div className="empty-icon"><History size={20} /></div><strong>No calculations yet</strong><p>Your recent calculations will appear here.</p></div>}
            <div className="tip-card"><span className="tip-icon"><Sparkles size={14} /></span><div><strong>Quick tip</strong><p>Use your keyboard to calculate. Press <kbd>Enter</kbd> for the result and <kbd>Esc</kbd> to reset.</p></div></div>
          </aside>
        </div>
      </section>
      <footer className="page-footer"><span>MADE FOR CLARITY.</span><span>DESIGNED TO KEEP YOU IN FLOW <span className="footer-star">✳</span></span></footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

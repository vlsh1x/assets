'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, CircleHelp, Inbox, LogOut, MessageSquare, Paperclip, Plus, Search, Send, ShieldCheck, UserRound, X } from 'lucide-react'

type User = { id: string; username: string; role: 'user' | 'operator' | 'admin' }
type BotAction = { action: 'problem-type' | 'device' | 'request-operator'; label: string; topic?: string; device?: string }
type Ticket = { id: string; author: string; assignedTo: string | null; title: string; category: string; problemType?: string; device?: string; status: string; line: number; rating: number | null; feedback: string; createdAt: number; updatedAt: number; preview?: string }
type Message = { id: string; sender: string; senderRole: string; text: string; attachmentPath?: string; attachmentName?: string; timestamp: number; actions?: BotAction[] }
type AuthResponse = { user: User | null }
type TicketsResponse = { tickets: Ticket[]; isOperator: boolean }
type MessagesResponse = { messages: Message[]; ticket: Ticket }
const getJson = async (url: string) => { const response = await fetch(url, { cache: 'no-store' }); const data = await response.json().catch(() => null); if (!response.ok || !data) throw new Error(data?.error || 'Сервис временно недоступен. Попробуйте позже.'); return data }
const readResponse = async (response: Response, fallback: string) => { const data = await response.json().catch(() => null); if (!response.ok || !data) throw new Error(data?.error || fallback); return data }
const categories = ['Техническая проблема', 'Вопрос по аккаунту', 'Предложение', 'Другое']
const statuses = ['Бот', 'Ожидает оператора', 'В работе', 'Закрыт']
const isOperator = (user?: User | null) => user?.role === 'admin' || user?.role === 'operator'
const dateLabel = (timestamp: number) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(timestamp)
const dateHeading = (timestamp: number) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(timestamp)
const statusLabel = (status: string) => status === 'Бот' ? 'Бот' : status === 'Ожидает оператора' ? 'Ожидает подключения специалиста' : status === 'В работе' ? 'Специалист в чате' : 'Закрыт'

export default function Portal() {
  const router = useRouter()
  const { data: auth, error: authError, mutate: refreshAuth } = useSWR<AuthResponse>('/support/api/auth', getJson, { revalidateOnFocus: true })
  const user = auth?.user
  const operator = isOperator(user)
  const [view, setView] = useState('queue')
  const ticketsKey = user ? `/support/api/tickets${operator ? `?view=${view}` : ''}` : null
  const { data: ticketData, error: ticketError, mutate: refreshTickets } = useSWR<TicketsResponse>(ticketsKey, getJson, { refreshInterval: 8000, revalidateOnFocus: true })
  const tickets = ticketData?.tickets || []
  const [activeId, setActiveId] = useState('')
  const [mobileChatOpen, setMobileChatOpen] = useState(false)
  const activeTicket = tickets.find((ticket) => ticket.id === activeId) || tickets[0]
  const [cursor, setCursor] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const messageKey = user && activeTicket ? `/support/api/messages?ticketId=${activeTicket.id}${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}` : null
  const { data: messageData, error: messageError, mutate: refreshMessages } = useSWR<MessagesResponse>(messageKey, getJson, { refreshInterval: () => typeof document !== 'undefined' && document.visibilityState === 'visible' ? 2500 : 0, revalidateOnFocus: true })
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [attachment, setAttachment] = useState<{ pathname: string; name: string } | null>(null)
  const [authForm, setAuthForm] = useState({ username: '', password: '' })
  const [ticketForm, setTicketForm] = useState({ title: '', category: categories[0], description: '' })
  const [showTicketForm, setShowTicketForm] = useState(false)
  const filteredTickets = useMemo(() => tickets.filter((ticket) => `${ticket.title} ${ticket.author} ${ticket.category} ${ticket.preview || ''}`.toLowerCase().includes(search.toLowerCase())), [tickets, search])

  useEffect(() => {
    if (!activeTicket) { setMessages([]); setCursor(''); return }
    setMessages([]); setCursor(''); setDraft(''); setAttachment(null)
  }, [activeTicket?.id])
  useEffect(() => {
    if (!messageData?.messages?.length) return
    setMessages((previous) => {
      const known = new Set(previous.map((message) => message.id))
      return [...previous, ...messageData.messages.filter((message) => !known.has(message.id))].slice(-500)
    })
    const last = messageData.messages[messageData.messages.length - 1]
    if (last?.id && last.id !== cursor) setCursor(last.id)
  }, [messageData, cursor])

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice('')
    try {
      const response = await fetch('/support/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: authMode, ...authForm }) })
      const data = await readResponse(response, 'Не удалось выполнить вход. Попробуйте позже.')
      await refreshAuth(data, { revalidate: false }); setAuthForm({ username: '', password: '' }); setNotice('Вход выполнен'); router.refresh()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Произошла ошибка') } finally { setBusy(false) }
  }
  async function signOut() {
    await fetch('/support/api/auth', { method: 'DELETE' }); await refreshAuth({ user: null }, { revalidate: false }); setMessages([]); setActiveId(''); setNotice('Вы вышли из аккаунта')
  }
  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice('')
    try {
      const response = await fetch('/support/api/tickets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ticketForm) }); const data = await readResponse(response, 'Не удалось создать обращение. Попробуйте позже.')
      setActiveId(data.ticket.id); setMobileChatOpen(true); setShowTicketForm(false); setTicketForm({ title: '', category: categories[0], description: '' }); await refreshTickets(); setView('all'); setNotice('Новое обращение создано')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Произошла ошибка') } finally { setBusy(false) }
  }
  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if ((!draft.trim() && !attachment) || !activeTicket) return
    const body = { ticketId: activeTicket.id, text: draft.trim(), attachmentPath: attachment?.pathname, attachmentName: attachment?.name }
    setBusy(true)
    try {
      const response = await fetch('/support/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const data = await readResponse(response, 'Не удалось отправить сообщение. Попробуйте позже.')
      setMessages((previous) => [...previous, data.message].slice(-500)); setCursor(data.message.id); setDraft(''); setAttachment(null); await refreshTickets()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Произошла ошибка') } finally { setBusy(false) }
  }
  async function runBotAction(action: BotAction) {
    if (!activeTicket || busy) return
    setBusy(true); setNotice('')
    try {
      const response = await fetch('/support/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketId: activeTicket.id, action: action.action, topic: action.topic, device: action.device }) })
      const data = await readResponse(response, 'Не удалось выполнить действие. Попробуйте позже.')
      if (data.message) setMessages((previous) => [...previous, data.message].slice(-500))
      setCursor(data.message?.id || ''); await refreshTickets(); await refreshMessages()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Произошла ошибка') } finally { setBusy(false) }
  }
  async function uploadFile(file?: File) {
    if (!file || !activeTicket) return
    const form = new FormData(); form.set('file', file); form.set('ticketId', activeTicket.id); setBusy(true); setNotice('')
    try { const response = await fetch('/support/api/upload', { method: 'POST', body: form }); const data = await readResponse(response, 'Не удалось загрузить файл. Попробуйте позже.'); setAttachment(data) }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось загрузить файл') } finally { setBusy(false) }
  }
  async function ticketAction(action: string, status?: string) {
    if (!activeTicket) return
    setBusy(true)
    try {
      const response = await fetch(`/support/api/tickets/${activeTicket.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, status }) }); const data = await readResponse(response, 'Не удалось обновить обращение. Попробуйте позже.')
      setNotice('Обращение обновлено'); await refreshTickets(); await refreshMessages()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Произошла ошибка') } finally { setBusy(false) }
  }
  function handleComposerKey(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !(event.nativeEvent.isComposing || event.keyCode === 229)) { event.preventDefault(); event.currentTarget.form?.requestSubmit() }
  }
  const hasError = authError || ticketError || messageError

  if (!user) return <main className="auth-screen">
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-brand"><span className="brand-mark"><MessageSquare size={18}/></span><span>Поддержка</span></div>
      <div className="auth-kicker">ЗАЩИЩЁННЫЙ ДОСТУП</div>
      <h1 id="auth-title">{authMode === 'login' ? 'Вход в аккаунт' : 'Создание аккаунта'}</h1>
      <p className="auth-description">Войдите, чтобы написать в поддержку и следить за обращениями.</p>
      <form className="auth-form" onSubmit={submitAuth}>
        <label>Имя пользователя<input value={authForm.username} onChange={(event) => setAuthForm({ ...authForm, username: event.target.value })} minLength={3} maxLength={24} pattern="[A-Za-z0-9_-]+" autoComplete="username" required placeholder="Имя пользователя"/></label>
        <label>Пароль<input type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} minLength={10} maxLength={128} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required placeholder="Не менее 10 символов"/></label>
        {authError && <p className="inline-error" role="alert">Не удалось проверить сессию. Обновите страницу.</p>}
        <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Подождите…' : authMode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
      </form>
      <button className="switch-auth" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setNotice('') }}>{authMode === 'login' ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}</button>
      <div className="auth-security"><ShieldCheck size={14}/> Данные аккаунта защищены</div>
    </section>
    {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть уведомление"><X size={14}/></button></div>}
  </main>

  return <main className={`messenger-shell ${mobileChatOpen ? 'mobile-chat' : ''}`}>
    <aside className="icon-rail" aria-label="Основная навигация">
      <div className="rail-mark" aria-label="Поддержка">П</div>
      <button className="rail-button selected" aria-label="Чаты" title="Чаты"><MessageSquare size={19}/></button>
      {operator && <button className="rail-button" aria-label="Очередь" title="Очередь" onClick={() => { setView('queue'); setActiveId('') }}><Inbox size={19}/></button>}
      <div className="rail-spacer"/>
      <button className="rail-button" aria-label={`Профиль ${user.username}`} title={`Профиль: ${user.username}`}><UserRound size={19}/></button>
      <button className="rail-button" onClick={signOut} aria-label="Выйти из аккаунта" title="Выйти"><LogOut size={18}/></button>
    </aside>

    <aside className="conversation-sidebar">
      <div className="sidebar-top"><div className="sidebar-title"><div><span className="online-indicator"/>В сети</div><button className="new-ticket-button" onClick={() => setShowTicketForm(true)} aria-label="Новое обращение" title="Новое обращение"><Plus size={20}/></button></div>
        <label className="search-field"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск по чатам" aria-label="Поиск по чатам"/></label>
        <div className="list-heading"><span>{operator ? view === 'queue' ? 'Очередь' : view === 'mine' ? 'Мои обращения' : view === 'closed' ? 'Закрытые' : 'Все обращения' : 'Мои обращения'}</span><span>{filteredTickets.length}</span></div>
        {operator && <div className="operator-tabs" role="tablist" aria-label="Список обращений">{[{ id: 'queue', label: 'Очередь' }, { id: 'all', label: 'Все' }, { id: 'mine', label: 'Мои' }, { id: 'closed', label: 'Закрытые' }].map((tab) => <button key={tab.id} role="tab" aria-selected={view === tab.id} className={view === tab.id ? 'active' : ''} onClick={() => { setView(tab.id); setActiveId('') }}>{tab.label}</button>)}</div>}
      </div>
      <div className="conversation-list">{filteredTickets.map((ticket) => {
        const title = ticket.title
        const subtitle = operator ? `Автор: ${ticket.author} · ${ticket.preview || ticket.category}` : ticket.preview || ticket.category
        return <button key={ticket.id} onClick={() => { setActiveId(ticket.id); setMobileChatOpen(true) }} className={`conversation-item ${activeTicket?.id === ticket.id ? 'active' : ''}`}>
          <span className="conversation-avatar">{(title || '?').slice(0, 2).toUpperCase()}</span>
          <span className="conversation-summary"><span className="conversation-name-row"><strong>{title}</strong><time>{dateLabel(ticket.updatedAt)}</time></span><span className="conversation-subject">{subtitle}</span><span className="conversation-status"><i className={`status-dot status-${statusClass(ticket.status)}`}/>{ticket.status}</span></span>
        </button>
      })}{!filteredTickets.length && <div className="list-empty"><MessageSquare size={19}/><strong>{ticketData ? 'Обращений пока нет' : 'Загружаем обращения'}</strong><span>{ticketData ? 'Создайте новое обращение, чтобы начать.' : 'Обновляем список чатов.'}</span></div>}</div>
      <div className="sidebar-account"><span className="account-avatar">{user.username.slice(0, 1).toUpperCase()}</span><span className="account-label"><strong>{user.username}</strong><span>{operator ? 'Специалист поддержки' : 'Пользователь'}</span></span>{operator && <ShieldCheck size={15} className="account-shield"/>}</div>
    </aside>

    <section className="chat-area" aria-label="Окно переписки">
      {activeTicket ? <>
        <header className="chat-topbar"><button className="mobile-back" onClick={() => setMobileChatOpen(false)} aria-label="Вернуться к списку обращений"><ArrowLeft size={18}/></button><div className="chat-identity"><span className="chat-avatar">{activeTicket.title.slice(0, 2).toUpperCase()}</span><div><h1>{activeTicket.title}</h1><p><span className={`status-dot status-${statusClass(activeTicket.status)}`}/>{statusLabel(activeTicket.status)}</p></div></div>
          <div className="chat-actions">{operator && activeTicket.status === 'Ожидает оператора' && <button className="secondary-button" onClick={() => ticketAction('claim')} disabled={busy}>Подключиться к чату</button>}{activeTicket.status !== 'Закрыт' && <button className="close-ticket-button" onClick={() => ticketAction(operator ? 'status' : 'close', operator ? 'Закрыт' : undefined)} disabled={busy}>Закрыть вопрос</button>}{operator && <label className="status-select"><span className="sr-only">Статус обращения</span><select value={activeTicket.status} onChange={(event) => ticketAction('status', event.target.value)} aria-label="Статус обращения">{statuses.map((status) => <option key={status}>{status}</option>)}</select><ChevronDown size={13}/></label>}</div>
        </header>
        <div className="thread-info"><span>Обращение №{activeTicket.id.slice(0, 8).toUpperCase()}</span><span>{activeTicket.category}</span>{activeTicket.problemType && <span>{activeTicket.problemType}</span>}{activeTicket.device && <span>{activeTicket.device}</span>}{operator && <span>Автор: {activeTicket.author}</span>}</div>
        <div className="message-scroll"><div className="day-separator"><span>{dateHeading(activeTicket.createdAt)}</span></div>
          {messages.map((message) => {
            const own = message.sender === user.username
            const bot = message.senderRole === 'Бот'
            return <article className={`message-row ${own ? 'own' : ''}`} key={message.id}>
              {!own && <span className={`message-avatar ${bot ? 'bot-avatar' : ''}`}>{bot ? 'Б' : (message.sender || 'С').slice(0, 1).toUpperCase()}</span>}
              <div className="message-stack"><div className="message-byline">{!own && <><strong>{bot ? 'Помощник поддержки' : message.sender}</strong><span>{message.senderRole}</span></>}<time>{dateLabel(message.timestamp)}</time></div>
                {message.text && <div className="message-bubble">{message.text}</div>}
                {message.attachmentPath && <a className="attachment-card" href={`/support/api/file?pathname=${encodeURIComponent(message.attachmentPath)}`}><Paperclip size={16}/><span>{message.attachmentName || 'Вложенный файл'}<small>Открыть вложение</small></span></a>}
                {message.actions?.length ? <div className="bot-actions">{message.actions.map((action) => <button key={`${action.action}-${action.topic || ''}`} onClick={() => runBotAction(action)} disabled={busy || activeTicket.status === 'Закрыт'}>{action.label}</button>)}</div> : null}
              </div>
            </article>
          })}
          {!messages.length && <div className="list-empty"><CircleHelp size={20}/>Загружаем переписку</div>}
        </div>
        {activeTicket.status === 'Закрыт' ? <div className="closed-banner"><Check size={16}/> Обращение закрыто</div> : <form className="composer" onSubmit={sendMessage}>
          {attachment && <div className="pending-file"><Paperclip size={14}/>{attachment.name}<button type="button" onClick={() => setAttachment(null)} aria-label="Убрать вложение"><X size={14}/></button></div>}
          <div className="composer-box"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKey} placeholder="Сообщение..." aria-label="Сообщение" rows={1}/><div className="composer-controls"><label className="composer-icon" aria-label="Прикрепить файл" title="Прикрепить файл"><Paperclip size={18}/><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,application/zip" onChange={(event) => uploadFile(event.target.files?.[0])} hidden/></label><span className="composer-hint">Enter — отправить · Shift + Enter — новая строка</span><button className="send-button" type="submit" disabled={busy || (!draft.trim() && !attachment)} aria-label="Отправить сообщение"><Send size={16}/></button></div></div>
        </form>}
      </> : <div className="empty-chat"><div className="empty-chat-mark"><MessageSquare size={22}/></div><h1>Поддержка</h1><p>Выберите обращение из списка или начните новый диалог.</p><button className="secondary-button" onClick={() => setShowTicketForm(true)}><Plus size={16}/> Новое обращение</button></div>}
    </section>

    {showTicketForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowTicketForm(false) }}><section className="ticket-dialog" role="dialog" aria-modal="true" aria-labelledby="ticket-title"><div className="dialog-heading"><div><span>НОВОЕ ОБРАЩЕНИЕ</span><h2 id="ticket-title">Опишите вопрос</h2></div><button className="icon-button" onClick={() => setShowTicketForm(false)} aria-label="Закрыть окно"><X size={18}/></button></div><form className="ticket-form" onSubmit={createTicket}><div className="ticket-service-field"><span>Сервис, игра или программа</span><div className="service-presets" role="group" aria-label="Категория сервиса">{categories.map((category) => <button key={category} type="button" className={ticketForm.category === category ? 'selected' : ''} aria-pressed={ticketForm.category === category} onClick={() => setTicketForm({ ...ticketForm, category })}>{category}</button>)}</div><input value={ticketForm.title} onChange={(event) => setTicketForm({ ...ticketForm, title: event.target.value })} minLength={2} maxLength={120} required placeholder="Например, Chrome, Minecraft или Instagram" aria-label="Название сервиса, игры или программы"/></div><label>Описание проблемы<textarea value={ticketForm.description} onChange={(event) => setTicketForm({ ...ticketForm, description: event.target.value })} minLength={10} maxLength={6000} required placeholder="Расскажите, что произошло" rows={4}/></label><button className="primary-button" disabled={busy}>{busy ? 'Создаём…' : 'Создать обращение'}</button></form></section></div>}
    {hasError && user && <div className="toast error-toast" role="alert">{ticketError?.message || messageError?.message || 'Не удалось загрузить данные. Обновите страницу.'}</div>}{notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть уведомление"><X size={14}/></button></div>}
  </main>
}
function statusClass(status: string) { if (status === 'Закрыт') return 'closed'; if (status === 'В работе') return 'progress'; if (status === 'Ожидает оператора') return 'waiting'; return 'bot' }

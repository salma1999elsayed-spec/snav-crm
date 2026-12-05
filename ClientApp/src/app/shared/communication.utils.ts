export function openTeamsChat(email: string, subject = ''): void {
  if (!email) return;
  const users = encodeURIComponent(email);
  const message = subject ? `&message=${encodeURIComponent(subject)}` : '';
  window.open(`https://teams.microsoft.com/l/chat/0/0?users=${users}${message}`, '_blank', 'noopener');
}

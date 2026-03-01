import { ipcRenderer } from 'electron';

const pickUsername = (form: HTMLFormElement): string => {
  const candidates = Array.from(form.querySelectorAll<HTMLInputElement>('input'));
  const userInput = candidates.find((input) => {
    const type = input.type.toLowerCase();
    return (type === 'text' || type === 'email' || type === 'username') && input.value.trim().length > 0;
  });

  return userInput?.value.trim() ?? '';
};

const hasPassword = (form: HTMLFormElement): boolean =>
  Array.from(form.querySelectorAll<HTMLInputElement>('input[type="password"]')).some((input) => input.value.trim().length > 0);

window.addEventListener('DOMContentLoaded', () => {
  const forms = Array.from(document.querySelectorAll<HTMLFormElement>('form'));
  for (const form of forms) {
    form.addEventListener('submit', () => {
      if (!hasPassword(form)) {
        return;
      }

      const username = pickUsername(form);
      ipcRenderer.send('passwords:form-submitted', {
        username,
        href: window.location.href
      });
    });
  }
});

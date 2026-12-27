const dialog = document.querySelector<HTMLDialogElement>('#modal')!;
const form = document.querySelector<HTMLFormElement>('#modal-form')!;
const content = document.querySelector<HTMLElement>('#modal-content')!;
const title = document.querySelector<HTMLElement>('#dialog-title')!;
const errorText = document.querySelector<HTMLElement>('#modal-error')!;
const submitButton = document.querySelector<HTMLButtonElement>('#modal-submit')!;
const closeButtons = dialog.querySelectorAll<HTMLButtonElement>('[data-action="close-modal"]');

interface DialogOptions {
  title: string;
  html: string;
  label: string;
  destructive?: boolean;
  submit: (values: FormData) => Promise<void>;
}

let action: DialogOptions['submit'];
let pending = false;

export function openDialog(options: DialogOptions): void {
  action = options.submit;
  title.textContent = options.title;
  content.innerHTML = options.html;
  errorText.hidden = true;
  errorText.textContent = '';
  submitButton.textContent = options.label;
  submitButton.classList.toggle('danger', Boolean(options.destructive));
  dialog.showModal();
  const firstField = content.querySelector<HTMLElement>('input, select, textarea');
  (firstField ?? closeButtons[1]).focus();
}

export function closeDialog(): void {
  if (!pending) dialog.close();
}

dialog.addEventListener('cancel', (event) => {
  if (pending) event.preventDefault();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending) return;

  const values = new FormData(form);
  const fields = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select');
  pending = true;
  errorText.hidden = true;
  submitButton.disabled = true;
  closeButtons.forEach((button) => { button.disabled = true; });
  fields.forEach((field) => { field.disabled = true; });
  try {
    await action(values);
    dialog.close();
  } catch (error) {
    errorText.textContent = error instanceof Error ? error.message : 'Не удалось сохранить изменения.';
    errorText.hidden = false;
  } finally {
    fields.forEach((field) => { field.disabled = false; });
    closeButtons.forEach((button) => { button.disabled = false; });
    submitButton.disabled = false;
    pending = false;
  }
});

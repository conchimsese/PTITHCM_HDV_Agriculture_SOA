type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const translated = new WeakSet<Field>();

function isField(target: EventTarget | null): target is Field {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

export function registerVietnameseValidation() {
  function clear(event: Event) {
    const field = event.target;
    if (isField(field) && translated.delete(field)) field.setCustomValidity('');
  }

  document.addEventListener('input', clear, true);
  document.addEventListener('change', clear, true);
  document.addEventListener(
    'invalid',
    (event) => {
      const field = event.target;
      if (!isField(field) || field.validity.customError) return;
      const validity = field.validity;
      const message = validity.valueMissing
        ? 'Vui lòng điền hoặc chọn thông tin ở mục này.'
        : validity.typeMismatch || validity.patternMismatch
          ? 'Thông tin chưa đúng định dạng. Vui lòng kiểm tra lại.'
          : validity.rangeUnderflow || validity.rangeOverflow || validity.stepMismatch
            ? 'Giá trị nằm ngoài phạm vi hoặc không đúng bước cho phép.'
            : 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.';
      field.setCustomValidity(message);
      translated.add(field);
      window.setTimeout(() => {
        if (translated.delete(field)) field.setCustomValidity('');
      });
    },
    true,
  );
}

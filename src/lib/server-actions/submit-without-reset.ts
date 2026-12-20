import { startTransition, type FormEvent } from 'react'

// React resets a form only when it runs the form action itself. Preventing the submit event and
// starting the action by hand keeps the typed text after an error; `action` stays on the form so a
// submit before hydration is not a native GET.
export function submitWithoutReset(formAction: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    startTransition(() => formAction(formData))
  }
}

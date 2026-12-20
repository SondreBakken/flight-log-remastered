'use client'

import { useRouter } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'

// This page is reached from several different clickable rows (pilot logbook, takeoff detail,
// flight feed, account activity, longest flights), so a hardcoded href="/" (#234) sent every
// visitor to the "Recent flights" feed instead of wherever they actually came from — for a
// signed-out user, or one following nobody, that's an empty page, not "back" to anything.
// router.back() returns to the real origin; falling back to "/" only fires when there's no
// in-app history to go back to (a direct load, a bookmark, or an arrival from another site),
// the one case a "back" affordance can't do better than "/" for anyway.
// navigation.canGoBack counts same-origin entries only, so an external page before this one
// (#441) sends the visitor to "/" instead of out of the app. Browsers without the Navigation API
// fall back to history.length, which counts cross-origin entries too and can still leave the app.
export function BackLink() {
  const router = useRouter()

  function goBack() {
    const navigation = (window as { navigation?: { canGoBack: boolean } }).navigation
    const hasInAppHistory = navigation ? navigation.canGoBack : window.history.length > 1
    if (hasInAppHistory) {
      router.back()
      return
    }
    router.push('/')
  }

  return (
    <button className="flex w-fit items-center gap-1 text-left text-sm underline underline-offset-2" onClick={goBack} type="button">
      <ChevronLeft aria-hidden="true" size={14} />
      Back
    </button>
  )
}

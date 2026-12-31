import { Plate } from '../ui/Plate'

interface FirstRunHintProps {
  visible: boolean
  onDismiss: () => void
}

export function FirstRunHint({ visible, onDismiss }: FirstRunHintProps) {
  if (!visible) return null

  return (
    <Plate
      variant="dark"
      data-testid="first-run-hint"
      className="px-3.5 py-2.5 max-w-[240px] text-[13px] leading-snug text-[#F6F7F4]"
      onClick={onDismiss}
    >
      <ul className="space-y-1">
        <li>Hold the arrow to walk</li>
        <li>Tap a door sign to go in</li>
        <li>Swipe to look around the junction</li>
      </ul>
    </Plate>
  )
}

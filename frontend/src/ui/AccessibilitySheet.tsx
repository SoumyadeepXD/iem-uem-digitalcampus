import { Volume2 } from 'lucide-react'
import { useA11yStore, type ContrastMode, type TextSize, type WalkControlMode } from '../store/useA11yStore'
import { Sheet } from './Sheet'

interface AccessibilitySheetProps {
  open: boolean
  onClose: () => void
  onDescribeView?: () => void
  onOpenHelp?: () => void
}

function SegmentButton({
  active,
  label,
  onClick,
  testId,
}: {
  active: boolean
  label: string
  onClick: () => void
  testId?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-testid={testId}
      onClick={onClick}
      className={`ct-focus-ring ct-target flex-1 px-3 py-2 rounded-[14px] border text-[14px] font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-[#8DB7AE] text-[#26323C] border-[#8DB7AE]'
          : 'bg-[#26323C]/70 text-[#EEF1F3] border-[var(--ct-hairline)] hover:brightness-105'
      }`}
    >
      {label}
    </button>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onToggle,
  testId,
}: {
  label: string
  hint?: string
  checked: boolean
  onToggle: () => void
  testId?: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[var(--ct-hairline)]">
      <div>
        <div className="ct-body text-[15px] text-[#EEF1F3]">{label}</div>
        {hint && <div className="ct-body text-[13px] text-[#C9D1D8]">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={onToggle}
        className={`ct-focus-ring ct-target px-4 rounded-full border text-[13px] font-medium shrink-0 cursor-pointer ${
          checked
            ? 'bg-[#8DB7AE] text-[#26323C] border-[#8DB7AE]'
            : 'bg-[#26323C]/70 text-[#EEF1F3] border-[var(--ct-hairline)]'
        }`}
      >
        {checked ? 'On' : 'Off'}
      </button>
    </div>
  )
}

export function AccessibilitySheet({
  open,
  onClose,
  onDescribeView,
  onOpenHelp,
}: AccessibilitySheetProps) {
  const a11y = useA11yStore()

  return (
    <Sheet open={open} title="Accessibility" onClose={onClose} testId="accessibility-sheet">
      <div className="space-y-4">
        {/* Text size */}
        <div>
          <div className="ct-body text-[14px] text-[#C9D1D8] mb-2">Text size</div>
          <div className="flex gap-2">
            {(
              [
                ['normal', 'Normal'],
                ['large', 'Large'],
                ['xl', 'Extra large'],
              ] as [TextSize, string][]
            ).map(([val, label]) => (
              <SegmentButton
                key={val}
                active={a11y.textSize === val}
                label={label}
                testId={`a11y-text-${val}`}
                onClick={() => a11y.update({ textSize: val })}
              />
            ))}
          </div>
        </div>

        {/* Contrast */}
        <div>
          <div className="ct-body text-[14px] text-[#C9D1D8] mb-2">Contrast</div>
          <div className="flex gap-2">
            {(
              [
                ['standard', 'Standard'],
                ['high', 'High'],
              ] as [ContrastMode, string][]
            ).map(([val, label]) => (
              <SegmentButton
                key={val}
                active={a11y.contrast === val}
                label={label}
                testId={`a11y-contrast-${val}`}
                onClick={() => a11y.update({ contrast: val })}
              />
            ))}
          </div>
        </div>

        {/* Walking mode */}
        <div>
          <div className="ct-body text-[14px] text-[#C9D1D8] mb-2">Walking</div>
          <div className="flex gap-2">
            {(
              [
                ['hold', 'Hold to walk'],
                ['tap', 'Tap to start and stop'],
              ] as [WalkControlMode, string][]
            ).map(([val, label]) => (
              <SegmentButton
                key={val}
                active={a11y.walkMode === val}
                label={label}
                testId={`a11y-walk-${val}`}
                onClick={() => a11y.update({ walkMode: val })}
              />
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <ToggleRow
            label="Reduce motion"
            hint="Stops video autoplay, parallax, and door animations"
            checked={a11y.reduceMotion}
            testId="a11y-reduce-motion"
            onToggle={() => a11y.update({ reduceMotion: !a11y.reduceMotion })}
          />
          <ToggleRow
            label="Bigger buttons"
            hint="Raises touch targets to 60 px"
            checked={a11y.biggerButtons}
            testId="a11y-bigger-buttons"
            onToggle={() => a11y.update({ biggerButtons: !a11y.biggerButtons })}
          />
          <ToggleRow
            label="Walk buttons"
            hint="On-screen forward, back, turn, and branch buttons"
            checked={a11y.walkButtons}
            testId="a11y-walk-buttons"
            onToggle={() => a11y.update({ walkButtons: !a11y.walkButtons })}
          />
          <ToggleRow
            label="Speak location changes"
            checked={a11y.speakChanges}
            testId="a11y-speak-changes"
            onToggle={() => a11y.update({ speakChanges: !a11y.speakChanges })}
          />
          <ToggleRow
            label="Lift sounds"
            checked={a11y.liftSounds}
            testId="a11y-lift-sounds"
            onToggle={() => a11y.update({ liftSounds: !a11y.liftSounds })}
          />
          <ToggleRow
            label="Video sound"
            checked={a11y.videoSound}
            testId="a11y-video-sound"
            onToggle={() => a11y.update({ videoSound: !a11y.videoSound })}
          />
        </div>

        {onDescribeView && (
          <button
            type="button"
            data-testid="a11y-describe-btn"
            onClick={onDescribeView}
            className="ct-focus-ring ct-target w-full px-4 rounded-[14px] bg-[#8DB7AE] text-[#26323C] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-5 h-5" aria-hidden="true" />
            <span>Describe this view</span>
          </button>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {onOpenHelp && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenHelp()
              }}
              className="ct-focus-ring ct-target flex-1 px-4 rounded-[14px] border border-[var(--ct-hairline)] bg-[#26323C]/70 text-[#EEF1F3] text-[14px] cursor-pointer"
            >
              Keyboard shortcuts
            </button>
          )}
          <button
            type="button"
            data-testid="a11y-reset-btn"
            onClick={() => a11y.resetToDefaults()}
            className="ct-focus-ring ct-target flex-1 px-4 rounded-[14px] border border-[var(--ct-hairline)] bg-[#26323C]/70 text-[#C9D1D8] hover:text-[#EEF1F3] text-[14px] cursor-pointer"
          >
            Reset to defaults
          </button>
        </div>
      </div>
    </Sheet>
  )
}

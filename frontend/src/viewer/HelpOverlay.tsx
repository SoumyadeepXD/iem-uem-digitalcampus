import { useA11yStore } from '../store/useA11yStore'
import { Sheet } from '../ui/Sheet'

interface HelpOverlayProps {
  open: boolean
  onClose: () => void
}

export function HelpOverlay({ open, onClose }: HelpOverlayProps) {
  const a11y = useA11yStore()

  return (
    <Sheet open={open} title="Controls and gestures" onClose={onClose} testId="help-overlay">
      <div className="space-y-5 text-[14px] leading-relaxed text-[#EEF1F3]">
        <label className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--ct-hairline)] px-3 py-2.5 min-h-[48px] cursor-pointer">
          <span className="ct-display text-[14px] font-normal text-[#EEF1F3]">Lift sounds</span>
          <input
            type="checkbox"
            checked={a11y.liftSounds}
            onChange={(e) => a11y.update({ liftSounds: e.target.checked })}
            className="w-5 h-5 accent-[#8DB7AE]"
          />
        </label>
        <section>
          <h3 className="ct-display text-[16px] font-normal mb-2">Touch gestures</h3>
          <ul className="space-y-1.5 text-[#C9D1D8]">
            <li>Tap or hold the forward plate to walk.</li>
            <li>Slide up on the forward plate to lock cruise mode.</li>
            <li>Swipe up, down, left, or right on the scene to step or turn.</li>
            <li>Tap a door sign or floor decal to enter a room or branch.</li>
            <li>Pinch to zoom into the current frame.</li>
          </ul>
        </section>

        <section>
          <h3 className="ct-display text-[16px] font-normal mb-2">Keyboard shortcuts</h3>
          <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[#C9D1D8]">
            <dt className="text-[#EEF1F3] font-medium">W / Up</dt>
            <dd>Walk forward</dd>
            <dt className="text-[#EEF1F3] font-medium">S / Down</dt>
            <dd>Step back</dd>
            <dt className="text-[#EEF1F3] font-medium">A / D or Left / Right</dt>
            <dd>Turn at junction</dd>
            <dt className="text-[#EEF1F3] font-medium">T</dt>
            <dd>Turn around</dd>
            <dt className="text-[#EEF1F3] font-medium">PageUp / PageDown</dt>
            <dd>Call lift or stairs</dd>
            <dt className="text-[#EEF1F3] font-medium">D</dt>
            <dd>Describe this view</dd>
            <dt className="text-[#EEF1F3] font-medium">Space</dt>
            <dd>Pause or resume walkthrough</dd>
            <dt className="text-[#EEF1F3] font-medium">M</dt>
            <dd>Toggle map</dd>
            <dt className="text-[#EEF1F3] font-medium">F</dt>
            <dd>Toggle fullscreen</dd>
            <dt className="text-[#EEF1F3] font-medium">?</dt>
            <dd>Open this help</dd>
          </dl>
        </section>
      </div>
    </Sheet>
  )
}

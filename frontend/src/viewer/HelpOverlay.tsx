import { useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { isLiftSoundEnabled, setLiftSoundEnabled } from './lift/liftSound'

interface HelpOverlayProps {
  open: boolean
  onClose: () => void
}

export function HelpOverlay({ open, onClose }: HelpOverlayProps) {
  const [soundOn, setSoundOn] = useState(() => isLiftSoundEnabled())

  return (
    <Sheet open={open} title="Controls and gestures" onClose={onClose} testId="help-overlay">
      <div className="space-y-5 text-[14px] leading-relaxed text-[#F6F7F4]">
        <label className="flex items-center justify-between gap-3 rounded-[10px] border border-[rgba(246,247,244,0.16)] px-3 py-2.5 min-h-[48px] cursor-pointer">
          <span className="ct-display text-[14px] font-semibold text-[#F6F7F4]">Lift sounds</span>
          <input
            type="checkbox"
            checked={soundOn}
            onChange={(e) => {
              const v = e.target.checked
              setSoundOn(v)
              setLiftSoundEnabled(v)
            }}
            className="w-5 h-5 accent-[#0FA38F]"
          />
        </label>
        <section>
          <h3 className="ct-display text-[16px] font-semibold mb-2">Touch gestures</h3>
          <ul className="space-y-1.5 text-[#A9B6C2]">
            <li>Tap or hold the forward plate to walk.</li>
            <li>Slide up on the forward plate to lock cruise mode.</li>
            <li>Swipe up, down, left, or right on the scene to step or turn.</li>
            <li>Tap a door sign or floor decal to enter a room or branch.</li>
            <li>Pinch to zoom into the current frame.</li>
          </ul>
        </section>

        <section>
          <h3 className="ct-display text-[16px] font-semibold mb-2">Keyboard shortcuts</h3>
          <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[#A9B6C2]">
            <dt className="text-[#F6F7F4] font-semibold">W / Up</dt>
            <dd>Walk forward</dd>
            <dt className="text-[#F6F7F4] font-semibold">S / Down</dt>
            <dd>Step back</dd>
            <dt className="text-[#F6F7F4] font-semibold">A / D or Left / Right</dt>
            <dd>Turn at junction</dd>
            <dt className="text-[#F6F7F4] font-semibold">T</dt>
            <dd>Turn around</dd>
            <dt className="text-[#F6F7F4] font-semibold">Space</dt>
            <dd>Pause or resume walkthrough</dd>
            <dt className="text-[#F6F7F4] font-semibold">M</dt>
            <dd>Toggle map</dd>
            <dt className="text-[#F6F7F4] font-semibold">F</dt>
            <dd>Toggle fullscreen</dd>
            <dt className="text-[#F6F7F4] font-semibold">?</dt>
            <dd>Open this help</dd>
          </dl>
        </section>
      </div>
    </Sheet>
  )
}

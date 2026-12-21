import { CODE_LENGTH, type ClaimStage } from './claimFlow'

/**
 * The paper postcard that stays on the first-gift page through every step.
 * It is drawn, not photographed: the real front stays sealed until the code
 * opens it, so the stage shows only the back with its frame, stamp, postmark
 * and the handwritten code line. Each step settles the tilt (−8° → −2°) via
 * `data-stage`; the code line inks one mark per symbol, never the symbols.
 */
export function ClaimPaper({ stage, filled }: { stage: ClaimStage; filled: number }) {
  const inked = Math.max(0, Math.min(CODE_LENGTH, filled))
  return <div className="claim-paper" data-stage={stage} aria-hidden="true">
    <div className="claim-paper-tilt">
      <div className="claim-paper-sheet claim-paper-front"><span className="claim-paper-print" /></div>
      <div className="claim-paper-sheet claim-paper-back">
        <div className="card-back-frame"><span /></div>
        <span className="claim-paper-stamp"><span /></span>
        <span className="claim-paper-post" />
        <span className="claim-paper-lines"><i /><i /><i /></span>
        <span className="claim-paper-code">
          {Array.from({ length: CODE_LENGTH }, (_, index) => <i key={index} data-inked={index < inked || undefined}
            data-gap={index === 3 || index === 6 || undefined} />)}
        </span>
        <span className="card-back-imprint">REMANENCE</span>
      </div>
    </div>
  </div>
}

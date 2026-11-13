// Disabled: the wizard used a super-admin secret in the browser bundle (VITE_*), which leaks it.
// Re-enable only after a server-side admin session exists. Previous implementation: see git history.
interface OnboardingWizardProps {
  onClose: () => void
  onComplete?: () => void
}

export default function OnboardingWizard({ onClose }: OnboardingWizardProps) {
  return (
    <div className="onboarding-overlay" role="dialog" aria-modal="true">
      <div className="onboarding-modal">
        <div className="onboarding-header">
          <h2>Onboarding Wizard</h2>
          <button type="button" className="action-btn" onClick={onClose}>Close</button>
        </div>
        <p>Onboarding is run by the owner from the server</p>
      </div>
    </div>
  )
}

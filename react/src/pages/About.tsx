import UserGuide from './UserGuide';
/**
 * Expose task-focused help rather than engineering status, credentials or deployment instructions.
 */
export default function About() {
  return (
    <div className="about-workspace">
      <section className="panel about-summary">
        <div>
          <h2>Using ETS IPM</h2>
          <p className="muted">Practical guides for projects, daily work and administration.</p>
        </div>
        <p>
          Start with My Work for assigned tasks and checklists, or Project Register to open a
          project. Available actions depend on your role and the project’s saved access rules.
        </p>
      </section>
      <UserGuide />
      <section className="panel" aria-labelledby="help-support">
        <h2 id="help-support">Get help</h2>
        <p>
          Use <strong>Send feedback</strong> in the header to report a problem or suggest an
          improvement. Include the steps, expected result and a screenshot if useful. Keep passwords
          and sensitive information out of screenshots.
        </p>
        <p>
          Track your submissions under <strong>Feedback</strong>. If you cannot sign in or the
          application is unavailable, contact your company’s support team.
        </p>
      </section>
      <section className="panel help-about">
        <h2>About ETS IPM</h2>
        <p>
          Integrated Project Management brings projects, tasks, resource planning and reporting into
          one workspace. Project approvals record the person, time and decision; they are not
          cryptographic digital signatures.
        </p>
      </section>
    </div>
  );
}

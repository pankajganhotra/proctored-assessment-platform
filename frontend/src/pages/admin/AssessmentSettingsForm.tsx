import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { adminApi } from '../../api/endpoints';
import { PROCTORING_EVENT_TYPES, type AssessmentDetail, type AssessmentInput, type ProctoringEventType } from '../../api/types';
import { ErrorMessage } from '../../components/Feedback';
import { EVENT_LABELS } from '../../utils/format';

type FormState = Required<Omit<AssessmentInput, 'proctoring'>> & {
  trackedEvents: ProctoringEventType[];
  maxViolations: number;
  requireFullscreen: boolean;
};

const fromAssessment = (a: AssessmentDetail): FormState => ({
  title: a.title,
  description: a.description,
  instructions: a.instructions,
  durationMinutes: a.durationMinutes,
  negativeMarking: a.negativeMarking,
  trackedEvents: a.proctoring.trackedEvents,
  maxViolations: a.proctoring.maxViolations,
  requireFullscreen: a.proctoring.requireFullscreen,
});

export function AssessmentSettingsForm({
  assessment,
  readOnly,
  onSaved,
}: {
  assessment: AssessmentDetail;
  readOnly: boolean;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(() => fromAssessment(assessment));
  const [saved, setSaved] = useState(false);

  useEffect(() => setForm(fromAssessment(assessment)), [assessment]);

  const save = useMutation({
    mutationFn: () =>
      adminApi.updateAssessment(assessment.id, {
        title: form.title,
        description: form.description,
        instructions: form.instructions,
        durationMinutes: form.durationMinutes,
        negativeMarking: form.negativeMarking,
        proctoring: {
          trackedEvents: form.trackedEvents,
          maxViolations: form.maxViolations,
          requireFullscreen: form.requireFullscreen,
        },
      }),
    onSuccess: () => {
      setSaved(true);
      onSaved();
    },
  });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const toggleEvent = (type: ProctoringEventType) =>
    set(
      'trackedEvents',
      form.trackedEvents.includes(type) ? form.trackedEvents.filter((t) => t !== type) : [...form.trackedEvents, type],
    );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form className="card stack" onSubmit={onSubmit}>
      <div className="card-header" style={{ marginBottom: 0 }}>
        <h2>Settings</h2>
      </div>
      <fieldset disabled={readOnly} className="stack" style={{ border: 'none', padding: 0 }}>
        <div className="grid-2">
          <label className="field">
            <span>Title</span>
            <input required minLength={3} maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} />
          </label>
          <label className="field">
            <span>Duration (minutes)</span>
            <input
              type="number"
              required
              min={1}
              max={600}
              value={form.durationMinutes}
              onChange={(e) => set('durationMinutes', Number(e.target.value))}
            />
          </label>
        </div>
        <label className="field">
          <span>Description</span>
          <input maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </label>
        <label className="field">
          <span>Instructions shown before starting</span>
          <textarea maxLength={5000} value={form.instructions} onChange={(e) => set('instructions', e.target.value)} />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.negativeMarking} onChange={(e) => set('negativeMarking', e.target.checked)} />
          Negative marking (wrong objective answers lose each question's negative marks)
        </label>

        <fieldset className="stack">
          <legend>Proctoring</legend>
          <span className="muted small">Tracked events count as violations and appear on the timeline.</span>
          <div className="checkbox-grid">
            {PROCTORING_EVENT_TYPES.map((type) => (
              <label key={type} className="checkbox">
                <input type="checkbox" checked={form.trackedEvents.includes(type)} onChange={() => toggleEvent(type)} />
                {EVENT_LABELS[type]}
              </label>
            ))}
          </div>
          <div className="grid-2">
            <label className="field">
              <span>Violation limit</span>
              <input
                type="number"
                min={0}
                max={100}
                value={form.maxViolations}
                onChange={(e) => set('maxViolations', Number(e.target.value))}
              />
              <small className="muted">The attempt is submitted automatically at this count. 0 disables the limit.</small>
            </label>
            <label className="checkbox" style={{ alignSelf: 'center' }}>
              <input
                type="checkbox"
                checked={form.requireFullscreen}
                onChange={(e) => set('requireFullscreen', e.target.checked)}
              />
              Require fullscreen
            </label>
          </div>
        </fieldset>
      </fieldset>

      <ErrorMessage error={save.error} />
      {!readOnly && (
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save settings'}
          </button>
          {saved && <span className="muted small">Saved</span>}
        </div>
      )}
    </form>
  );
}

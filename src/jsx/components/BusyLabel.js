import React from 'react';

// Button content that shows a spinner and progress text while an action runs,
// e.g. <BusyLabel busy={pending === 'approve'} busyText="Approving…">Approve</BusyLabel>
export default function BusyLabel({ busy, busyText, children }) {
    if (!busy) return <>{children}</>;
    return <>
        <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true" />
        <span>{busyText}</span>
    </>;
}

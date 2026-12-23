// "shop.demo": a note for the next shift. Shows what a component of the app can use: the props its server code
// sends, the design system, and the panel's leave question while something typed is not saved.
import { refreshNavigation, useLeaveGuard, type AppBlockProps } from '@tinoleaf/renderer';
import { Button, Card, Textarea, useToast } from '@tinoleaf/renderer/tino-ui';
import { useState } from 'react';

interface ShiftNoteProps {
    /** Note left by the previous shift. */
    note?: string;
}

export default function ShiftNote({ props, page }: AppBlockProps<ShiftNoteProps>) {
    const toast = useToast();
    const [saved, setSaved] = useState(props.note ?? '');
    const [note, setNote] = useState(saved);
    const guard = useLeaveGuard({ dirty: note !== saved });

    const save = () => {
        setSaved(note);
        toast({ tone: 'ok', title: 'Đã ghi chú cho ca sau' });
        void refreshNavigation();
    };

    return (
        <Card title={page.title} sub="Ghi chú để lại cho ca sau">
            {guard.sessionBanner}
            <Textarea
                aria-label="Ghi chú cho ca sau"
                rows={5}
                value={note}
                onChange={(event) => setNote(event.target.value)}
            />
            <div className="mt-4 flex justify-end">
                <Button kind="primary" disabled={note === saved || guard.isSaveBlocked} onClick={save}>
                    Lưu ghi chú
                </Button>
            </div>
            {guard.leaveDialog}
        </Card>
    );
}

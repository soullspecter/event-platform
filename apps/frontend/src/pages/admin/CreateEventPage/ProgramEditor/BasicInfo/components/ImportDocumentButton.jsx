import { useState } from 'react';
import './ImportDocumentButton.scss';

export default function ImportDocumentButton({ onImported }) {
    const [isUploading, setIsUploading] = useState(false);

    const handleFileUpload = async (event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];

        if (!file) return;

        setIsUploading(true);

        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch('http://localhost:8000/drafts/from-document', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'Ошибка при создании черновика');
            }

            const data = await response.json();

            if (onImported) {
                onImported(data.eventId);
            } else {
                window.location.reload();
            }
        } catch (error) {
            console.error(error);
            alert('Произошла ошибка: ' + error.message);
        } finally {
            setIsUploading(false);
            input.value = '';
        }
    };

    return (
        <div className="import-document">
            <label className={`import-document__button ${isUploading ? 'is-loading' : ''}`}>
                <input type="file" accept=".doc,.docx,.md" onChange={handleFileUpload} disabled={isUploading} />

                <span>{isUploading ? 'ИИ анализирует документ...' : 'Загрузить положение (ИИ)'}</span>
            </label>
        </div>
    );
}

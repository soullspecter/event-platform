import { useState } from 'react';
import { apiRequest } from '../../../../../../shared/api/apiClient';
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
            const data = await apiRequest('/document-import', {
                method: 'POST',
                body: formData,
            });

            if (onImported) {
                onImported(data);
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

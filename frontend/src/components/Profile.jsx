import croix from '../assets/croix.png';
import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import './Connexion.css';
import './Profile.css';
import AdminSection from './AdminSection';


const profileSections = [
    { title: 'Informations personnelles', description: 'Nom, prénom et adresse e-mail' },
    { title: 'Préférences', description: 'Personnalisation de Cookera' },
    { title: 'Sécurité', description: 'Mot de passe et sécurité du compte' },
];

const adminSection = {title: 'Administration',
    description: 'Réservé aux administateurs'};

const preferenceDefaults = { nombre_parts: 2, regime_alimentaire: 'aucun' };

function SettingsWindow({ title, description, setActiveWindow, children }) {
    return (
        <div className="connexion-background profile-subwindow" role="presentation" onClick={() => setActiveWindow('')}>
            <section className="connexion-container profile-container profile-settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(event) => event.stopPropagation()}>
                <div className="connexion-header">
                    <h3 id="settings-title">{title}</h3>
                    <button className="profile-close" type="button" aria-label="Fermer" onClick={() => setActiveWindow('')}>
                        <img src={croix} alt="" />
                    </button>
                </div>
                {description && <p className="profile-settings-description">{description}</p>}
                {children}
            </section>
        </div>
    );
}

function FormFeedback({ status, error }) {
    return <>
        {status && <p className="profile-form-status" role="status">{status}</p>}
        {error && <p className="profile-form-error" role="alert">{error}</p>}
    </>;
}

function PersonnalInformations({ user, token, onUserUpdated, setActiveWindow }) {
    const [name, setName] = useState(user?.nom_utilisateur || '');
    const [email, setEmail] = useState(user?.email || '');
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');

    async function save(event) {
        event.preventDefault();
        setSaving(true); setStatus(''); setError('');
        try {
            await apiRequest(`/patch-user/${user.id}`, { method: 'PATCH', token, body: JSON.stringify({ nom_utilisateur: name.trim(), email: email.trim() }) });
            onUserUpdated({ ...user, nom_utilisateur: name.trim(), email: email.trim() });
            setStatus('Informations enregistrées.');
        } catch (saveError) { setError(saveError.message); }
        finally { setSaving(false); }
    }

    return <SettingsWindow title="Informations personnelles" description="Modifiez le nom et l’adresse e-mail associés à votre compte." setActiveWindow={setActiveWindow}>
        <form className="profile-settings-form" onSubmit={save}>
            <label>Nom d’utilisateur<input value={name} onChange={(event) => setName(event.target.value)} maxLength="50" autoComplete="name" required /></label>
            <label>Adresse e-mail<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength="225" autoComplete="email" required /></label>
            <FormFeedback status={status} error={error} />
            <button className="profile-save-button" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </form>
    </SettingsWindow>;
}

function Preferences({ user, token, onUserUpdated, setActiveWindow }) {
    const [values, setValues] = useState(preferenceDefaults);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        apiRequest('/list-users', { token }).then((rows) => {
            const current = rows?.[0];
            if (!cancelled && current) setValues({ nombre_parts: current.nombre_parts ?? 2, regime_alimentaire: current.regime_alimentaire ?? 'aucun' });
        }).catch((loadError) => { if (!cancelled) setError(loadError.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [token]);

    async function save(event) {
        event.preventDefault();
        setSaving(true); setStatus(''); setError('');
        try {
            await apiRequest(`/patch-user/${user.id}`, { method: 'PATCH', token, body: JSON.stringify(values) });
            onUserUpdated({ ...user, ...values });
            setStatus('Préférences enregistrées.');
        } catch (saveError) { setError(saveError.message); }
        finally { setSaving(false); }
    }

    return <SettingsWindow title="Préférences" description="Ces choix sont enregistrés sur votre compte." setActiveWindow={setActiveWindow}>
        {loading ? <p className="profile-settings-description" role="status">Chargement des préférences…</p> : <form className="profile-settings-form" onSubmit={save}>
            <label>Nombre de parts par défaut<input type="number" min="1" max="99" value={values.nombre_parts} onChange={(event) => setValues({ ...values, nombre_parts: Number(event.target.value) })} required /></label>
            <label>Régime alimentaire<select value={values.regime_alimentaire} onChange={(event) => setValues({ ...values, regime_alimentaire: event.target.value })}>
                <option value="aucun">Aucun</option><option value="végétarien">Végétarien</option><option value="vegan">Vegan</option><option value="sans_gluten">Sans gluten</option><option value="autre">Autre</option>
            </select></label>
            <div className="profile-unconnected"><strong>Notifications</strong><p>Les réglages de notifications ne sont pas encore enregistrés par Cookera.</p></div>
            <FormFeedback status={status} error={error} />
            <button className="profile-save-button" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </form>}
    </SettingsWindow>;
}

function Security({ user, token, onPasswordUpdated, setActiveWindow }) {
    const [newPassword, setNewPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');

    async function save(event) {
        event.preventDefault(); setStatus(''); setError('');
        if (newPassword !== confirmation) { setError('Les deux nouveaux mots de passe ne correspondent pas.'); return; }
        setSaving(true);
        try {
            await apiRequest(`/patch-user/${user.id}`, { method: 'PATCH', token, body: JSON.stringify({ mot_de_passe: newPassword }) });
            onPasswordUpdated();
            setStatus('Mot de passe modifié. Reconnectez-vous avec votre nouveau mot de passe.');
            setNewPassword(''); setConfirmation('');
        } catch (saveError) { setError(saveError.message); }
        finally { setSaving(false); }
    }

    return <SettingsWindow title="Sécurité" description="Choisissez un mot de passe d’au moins 12 caractères." setActiveWindow={setActiveWindow}>
        <form className="profile-settings-form" onSubmit={save}>
            <label>Nouveau mot de passe<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength="12" maxLength="128" autoComplete="new-password" required /></label>
            <label>Confirmer le nouveau mot de passe<input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength="12" maxLength="128" autoComplete="new-password" required /></label>
            <p className="profile-unconnected">La vérification du mot de passe actuel n’est pas prise en charge par l’API. Le nouveau mot de passe sera modifié directement.</p>
            <FormFeedback status={status} error={error} />
            <button className="profile-save-button" type="submit" disabled={saving}>{saving ? 'Modification…' : 'Modifier le mot de passe'}</button>
        </form>
    </SettingsWindow>;
}

function Profile({ user, token, onLogout, onUserUpdated, onRecipesChanged, setOpen }) {
    const [activeWindow, setActiveWindow] = useState('');
    const [healthCheck, setHealthCheck] = useState({ loading: false, status: '', error: '' });

    async function checkApiHealth() {
        setHealthCheck({ loading: true, status: '', error: '' });
        try {
            const apiUrl = `${window.location.protocol}//${window.location.hostname}:8000/health`;
            const response = await fetch(apiUrl);
            const data = await response.json();

            if (!response.ok) {
                throw new Error(`La requête a échoué (HTTP ${response.status}).`);
            }

            setHealthCheck({ loading: false, status: data.status ?? 'Réponse reçue', error: '' });
        } catch (error) {
            setHealthCheck({
                loading: false,
                status: '',
                error: error instanceof SyntaxError
                    ? 'La réponse du serveur ne contient pas de JSON valide.'
                    : error.message || 'Impossible de joindre le serveur.',
            });
        }
    }

    return (
        <div className="connexion-background" role="presentation" onClick={() => setOpen(false)}>
            <section className="connexion-container profile-container" role="dialog" aria-modal="true" aria-labelledby="profile-title" onClick={(event) => event.stopPropagation()}>
                <div className="connexion-header">
                    <h3 id="profile-title">Mon profil</h3>
                    <button className="profile-close" aria-label="Fermer" onClick={() => setOpen(false)}>
                        <img src={croix} alt="" />
                    </button>
                </div>
                <div className="profile-identity">
                    <div className="profile-avatar" aria-hidden="true">{(user?.nom_utilisateur || 'C').slice(0, 2).toUpperCase()}</div>
                    <h2>{user?.nom_utilisateur || 'Mon compte'}</h2>
                    <p>{user?.email}</p>
                    <span className="profile-status"><span />Compte connecté</span>
                </div>
                <div className="profile-section-list" aria-label="Mon compte">
                    {profileSections.map(({ title, description }) => (
                        <button className="profile-section" key={title} type="button"
                            onClick={() => setActiveWindow(title)}>
                            <span className="profile-section-copy"><strong>{title}</strong><small>{description}</small></span>
                            <span className="profile-chevron" aria-hidden="true">›</span>
                        </button>
                    ))}
                    {user?.role === 'ADMIN' && (
                        <button className="profile-section" key={adminSection.title} type="button"
                            onClick={() => setActiveWindow(adminSection.title)}>
                            <span className="profile-section-copy"><strong>{adminSection.title}</strong><small>{adminSection.description}</small></span>
                            <span className="profile-chevron" aria-hidden="true">›</span>
                        </button>
                    )}
                </div>
                {user?.role === 'ADMIN' && (
                    <div className="profile-health-check">
                    <button type="button" onClick={checkApiHealth} disabled={healthCheck.loading}>
                        {healthCheck.loading ? 'Vérification…' : 'Tester la connexion API'}
                    </button>
                    {healthCheck.status && <p role="status">API : {healthCheck.status}</p>}
                    {healthCheck.error && <p className="profile-health-error" role="alert">{healthCheck.error}</p>}
                    </div>
                    )}
                <button className="profile-logout" type="button" onClick={onLogout}>Se déconnecter</button>
                {activeWindow === "Informations personnelles" && (
                    <PersonnalInformations
                        user={user} token={token} onUserUpdated={onUserUpdated}
                        setActiveWindow={setActiveWindow} />
                )}
                {activeWindow === "Préférences" && (
                    <Preferences
                        user={user} token={token} onUserUpdated={onUserUpdated}
                        setActiveWindow={setActiveWindow} />
                )}
                {activeWindow === "Sécurité" && (
                    <Security
                        user={user} token={token} onPasswordUpdated={onLogout}
                        setActiveWindow={setActiveWindow} />
                )}
                {activeWindow === "Administration" && user?.role === "ADMIN" && (
                    <AdminSection
                        user={user}
                        token={token}
                        setActiveWindow={setActiveWindow}
                        onRecipesChanged={onRecipesChanged}
                    />
                )}
            </section>

        </div>
    );
}

export default Profile;

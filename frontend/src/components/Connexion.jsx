import croix from '../assets/croix.png';
import connexion from '../assets/connexion.png';
import './Connexion.css';
import { useState } from 'react';
import { apiRequest } from '../api';

function Connect({ setConnectOpen, onConnected, onAuthenticated }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setError('');
        setLoading(true);
        try {
            const session = await apiRequest('/login', {
                method: 'POST',
                body: JSON.stringify({ email, mot_de_passe: password }),
            });
            onAuthenticated({ token: session.access_token, user: session.user });
            onConnected();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="connexion-background">
            <section className='connexion-container' role="dialog" aria-modal="true" aria-labelledby="auth-title">
                <div className="connexion-header">
                    <h3 id="auth-title">Se connecter</h3>
                    <button type="button" aria-label="Fermer" onClick={() => setConnectOpen(false)}>
                        <img src={croix} alt="logo de fermeture"/>
                    </button>
                </div>
                <form onSubmit={handleSubmit}>
                    <div className='input-fields'>
                        <label><p>Mail:</p><input type='email' placeholder='exemple@hotmail.com' value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
                        <label><p>Mot de passe: </p><input type='password' value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
                    </div>
                    {error && <p className='check-connect' role="alert">{error}</p>}
                    <button className='connect-button' type="submit" disabled={loading}><p>{loading ? 'Connexion…' : 'Valider'}</p></button>
                </form>
            </section>
        </div>
    )
}

function CreateAccount({ setCreateOpen, onAuthenticated }) {
    const [nom, setNom] = useState('');
    const [prenom, setPrenom] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        if (password !== confirmation) { setError('Les mots de passe ne correspondent pas.'); return; }
        setError(''); setLoading(true);
        try {
            await apiRequest('/add-user', { method: 'POST', body: JSON.stringify({ nom_utilisateur: `${prenom} ${nom}`.trim(), email, mot_de_passe: password }) });
            const session = await apiRequest('/login', { method: 'POST', body: JSON.stringify({ email, mot_de_passe: password }) });
            onAuthenticated({ token: session.access_token, user: session.user });
            setCreateOpen(false);
        } catch (requestError) { setError(requestError.message); }
        finally { setLoading(false); }
    }

    return (
        <div className='connexion-background'>
            <section className='connexion-container' role="dialog" aria-modal="true" aria-labelledby="create-account-title">
                <div className="connexion-header">
                    <h3 id="create-account-title">Créer un compte</h3>
                    <button type="button" aria-label="Fermer" onClick={() => setCreateOpen(false)}><img src={croix} alt="logo de fermeture" /></button>
                </div>
                <form onSubmit={handleSubmit}>
                    <div className='input-fields'>
                        <label><p>Nom:</p><input type='text' placeholder='Durand' value={nom} onChange={(event) => setNom(event.target.value)} required /></label>
                        <label><p>Prenom:</p><input type='text' placeholder='Jean' value={prenom} onChange={(event) => setPrenom(event.target.value)} required /></label>
                        <label><p>Mail:</p><input type='email' placeholder='exemple@hotmail.com' value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
                        <label><p>Mot de passe: </p><input type='password' minLength="12" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
                        <label className='password-confirm'><p>Confirmer mot de passe: </p><input type='password' value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>
                    </div>
                    {error && <p className='check-connect' role="alert">{error}</p>}
                    <button className='connect-button' type="submit" disabled={loading}><p>{loading ? 'Création…' : 'Créer mon compte'}</p></button>
                </form>
            </section>
        </div>
    );
}

function Connexion({ isOpen, setOpen, onAuthenticated }) {
    const [connectOpen, setConnectOpen] = useState(false);
    const [createOpen, setCreateOpen] = useState(false);
    const handleConnected = () => { setConnectOpen(false); setOpen(false); };
    return (
        <div className="connexion-background">
            <section className='connexion-container' role="dialog" aria-modal="true" aria-labelledby="welcome-title">
                <div className="connexion-header">
                    <h3 id="welcome-title">Bienvenue sur Cookera !</h3>
                    <button type="button" aria-label="Fermer" onClick={() => setOpen(!isOpen)}><img src={croix} alt="logo de fermeture" /></button>
                </div>
                <img src={connexion} alt="logo de connexion" />
                <h3>Votre espace personnel</h3>
                <p className='connexion-instr'>Connectez-vous pour retrouver vos recettes, votre planning et vos préférences.</p>
                <button className='connect-button' type="button" onClick={() => setConnectOpen(!connectOpen)}><p>Se connecter</p></button>
                <button type="button" onClick={() => setCreateOpen(!createOpen)}><p>Créer un compte</p></button>
                <p className='connexion-instr'>Vous pouvez continuer à utiliser Cookera sans compte.</p>
                {connectOpen && <Connect setConnectOpen={setConnectOpen} onConnected={handleConnected} onAuthenticated={onAuthenticated} />}
                {createOpen && <CreateAccount setCreateOpen={setCreateOpen} onAuthenticated={(session) => { onAuthenticated(session); setOpen(false); }} />}
            </section>
        </div>
    );
}

export default Connexion;

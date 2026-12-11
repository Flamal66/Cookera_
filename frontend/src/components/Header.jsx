import './Header.css'

import profil from '../assets/connexion.png'
import { useState } from 'react';
import Connexion from './Connexion'
import Profile from './Profile'

function Header({ user, token, onUserUpdated, onRecipesChanged, onAuthenticated, onLogout }) {
    const [isOpen, setOpen] = useState(false);
    return (
        <>
            <div className='header'>
                <div>
                    <h1 className='title'>Cookera</h1>
                    <p className='txt'>Votre cuisine, mieux organisée.</p>
                </div>
                <button className='profile_button'
                    onClick={() => setOpen(!isOpen)}>
                    <img src={profil} alt="logo de profil" width={25} height={25}/>
                </button>
                {isOpen && (user ? (
                    <Profile user={user} token={token} onUserUpdated={onUserUpdated} onRecipesChanged={onRecipesChanged} setOpen={setOpen} onLogout={() => { onLogout(); setOpen(false); }} />
                ) : (
                    <Connexion
                        isOpen={isOpen}
                        setOpen={setOpen}
                        onAuthenticated={onAuthenticated}
                    />
                ))}
            </div>
            <hr className='barre'></hr>
        </>
    )
}

export default Header;

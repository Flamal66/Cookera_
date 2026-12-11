import planning from '../assets/calendrier_n.png'
import stock from '../assets/frigo.png'
import recette from '../assets/livre-ouvert.png'
import panier from '../assets/panier.png'
import './Navigation.css'


function Option({name, img, active, onSelect}) {
    return (
        <>
            <button className='button' onClick={() => onSelect(name)}>
                <img src={img} alt="logo" width={30} height={30}/>
                <p className={active ? 'active-nav' : ""}>{name}</p>
            </button>
        </>
    )
}


function Navigation({activePage, setActivePage}) {
    return (
        <div className="navBar">
            <Option
                name="Planning"
                img={planning}
                active={activePage === "Planning"}
                onSelect={setActivePage}
                />
            <Option
                name="Stock"
                img={stock}
                active={activePage === "Stock"}
                onSelect={setActivePage}
                />
            <Option
                name="Recettes"
                img={recette}
                active={activePage === "Recettes"}
                onSelect={setActivePage}
                />
            <Option
                name="Courses"
                img={panier}
                active={activePage === "Courses"}
                onSelect={setActivePage}
                />
        </div>
    ); 
}

export default Navigation;
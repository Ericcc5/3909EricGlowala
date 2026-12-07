//eric glowala #3157631
const express = require("express");
require('dotenv').config(); //I had to add some .env precautions so that render could still run while I keep the credentials hidden
const path = require("path");
const nunjucks = require("nunjucks");
const app = express();
let logo = path.join(__dirname,"pictures/MtgLogo.png");
//Mongo Stuff
const mongodb = require("mongodb");
const mongoose = require("mongoose");
//the credentials are read from the .env file
const uri = `mongodb+srv://${process.env.ERICDB_USER}:${process.env.ERICDB_PASSWORD}@${process.env.ERICDB_CLUSTER}/Ericscore?retryWrites=true&w=majority`;
//const client = new mongodb.MongoClient(uri);

//Define my card schema
const cardSchema = new mongoose.Schema({
    username: {type: String, required: true,},
    cardName: {type: String, required: true},
    EricScore:{type: Number, required: true },
    imageUrl: {type: String, required: true}});
    //and now we create a Model from the schema
const EricModel = mongoose.model("Ericscore", cardSchema);
mongoose.connect(uri).catch(console.log); //connected to the database

//now for session user stuff
const session = require("express-session");
const bcrypt = require("bcryptjs"); //this bycrypt is a module for hashing and stuff
const { error } = require("console");

//anoither schema for the users 
const userSchema = new mongoose.Schema({
    username: {type: String, required: true, unique: true,},
    passwordHash: {type: String, required: true}});

const UserModel = mongoose.model("User", userSchema);

const PORT = process.env.PORT || 3000;

// Register Nunjucks
nunjucks.configure("views", {
    autoescape: true,
    express: app,
    noCache: true
});
//MIDDLEWARE SECTION
app.use(express.json());
app.use(express.urlencoded({ extended: true })); //I finally handle URL-encoded data now from the login page! hooray!
//cookie
app.use(session({
    secret: process.env.SESSION_SECRET,
    cookie:{
        maxAge: 3600000 //this should be like 1 hour
    }
}))
app.use('/pictures', express.static(path.join(__dirname, 'pictures')));
app.use('/Style', express.static(path.join(__dirname, 'Style')));//added this for the new Css files 

//We can use route parameters to accept a cardname from the URL instead of using the form, automatically load the cardname into nunjucks
app.get("/card/:name", (req, res) => {
    console.log("parameter detected on serverside");
    res.render(__dirname+"/views/EricIndex.njk",{cardName:req.params.name});
});

//The homepage is the Card scoring page
app.get("/", (req, res) => {
    res.render(__dirname+"/views/EricIndex.njk");
});

//from the sidebar they can go to login via a GET request
app.get("/login", (req, res) => {
    res.render(__dirname+"/views/login.njk");
});


//from the login page POST requests are sent here:
app.post("/register", async (req, res) => {
    try {
        const username = req.body.username;
        const password = req.body.password;
        //I need to make sure they actually gave both the username and password
        if (!username || !password) return res.render(__dirname+"/views/reroute.njk",{message:"Error. Please enter both a username and password"});
        
        //Check whether the username already exists in my database
        const existingUser = await UserModel.findOne({username: username});
        if (existingUser) return res.render(__dirname+"/views/reroute.njk",{message:"Error. That username is already taken!"});

        //Hash and salt the password like the milestone asks
        const passwordHash = await bcrypt.hash(password, 12);

        //Create a new user document at this point because they passed inspection
        const newUser = new UserModel({
            username: username,
            passwordHash: passwordHash});
        await newUser.save();
        res.render(__dirname+"/views/reroute.njk",{message:"Account successfully created! now login."});

    } catch (error) {
       res.render(__dirname+"/views/reroute.njk",{message:error});
    }});

    //from the login page POST to login when they hit the submit button
    app.post("/login", async (req, res) => {
    try {
        const username = req.body.username;
        const password = req.body.password;

        //Check whether the username exists in my database
        const existingUser = await UserModel.findOne({username: username});
        if (!existingUser) return res.render(__dirname+"/views/reroute.njk",{message:"Incorrect username or password!"});

        //Compare the submitted password against the stored hash
        const validPassword = await bcrypt.compare(password,existingUser.passwordHash);
        if (!validPassword) return res.render(__dirname+"/views/reroute.njk",{message:"Incorrect username or password!"});
        
        //Create a new session!!!!!
        //I believe that express creates the cookie for me? I think I correctly have it set to expire in an hour above so these lines should make the cookie and it'll handle its own lifespan
        req.session.userID = existingUser._id.toString();
        req.session.username = existingUser.username;

        res.render(__dirname+"/views/reroute.njk",{message:"Successfully logged in!"});
    } catch (error) {
        res.render(__dirname+"/views/reroute.njk",{message:"Something went wrong during login: "+error});
    }
    });

    app.post("/logout", (req, res) => {
    req.session.destroy((error) => {//this ends the express session
        if (error) { return res.render(__dirname+"/views/reroute.njk",{message:error}); }
        res.clearCookie("connect.sid");//and this clears the session cookie
        res.render(__dirname+"/views/reroute.njk",{message:"Successfully logged out!"});       
    });
});
//HALL OF FAME TIME
app.get("/hall-of-fame", async (req, res) => {
    try {
        //only signed in users get to use my hall of fame
    if(!req.session.userID) throw new Error("You must be logged in to see the Hall of Fame!");

    const highestEntries = await EricModel
    .find()
    .sort({ EricScore: -1 }) //this should be descending according to the notes 
    .limit(20);

    const lowestEntries = await EricModel
    .find()
    .sort({ EricScore: 1 })//ascending means lowest to highest
    .limit(20);

    res.render("Hall.njk", {highestEntries: highestEntries,lowestEntries: lowestEntries,username: req.session.username});

    } catch (error) {
     res.render(__dirname+"/views/reroute.njk",{message:error});
    }
});

app.post("/uploadScore", async (req,res)=>{
    //make a new database element constructed from the input given from the frontend
    try {
    //first we gotta check if the user is even logged in:
    if(!req.session.userID) throw new Error("You must be logged in to submit an EricScore!");
    const newCard = new EricModel({
    username: req.session.username, //get the username from the cookie if the user is currently signed in
    cardName: req.body.cardName,
    EricScore: req.body.EricScore,
    imageUrl: req.body.imageUrl});
        await newCard.save();
    res.send("Sucessfully uploaded your card to the Ericscore Hall of Fame!");
    } catch (error) {
    res.send("error: "+ error);
    }
});

app.post("/ericscore",(req,res)=>{
    //note to self: when a card has no color (Eldrazi) the color identity will be == 0. If it's a land, power/toughness will be undefined.  
    const card = req.body; //I don't want to keep on typing req.body.blah blah blah
    ////console.log(card);
    let score = 0;
    // i'll make an array to keep track of the reasoning 
    let details = [];//This is where I'll keep track of the stuff to build the returned HTML with
    const favorites = ["Emrakul, the Aeons Torn", "Kozilek, the Great Distortion", "Ulamog, the Ceaseless Hunger", "Endbringer","All Is Dust", "Eldrazi Scion", "Glaring Fleshraker", "Fiendish Panda", "Kozilek's Command"];

    if (favorites.includes(card.name)) { //I am very biased
    score += 15;
    details.push("Eric's personal favorite: +15");}

    if (card.name == "Black Lotus"){ //this one is for you Mr. Beck
        score += 100;
        details.push("Black Lotus, The strongest card: +100");}

        //check the colors of the card
        //I only specifically track up to two colors
    let colors = card.color_identity;
    if(colors==0){score +=5; details.push("Colorless Cards are awesome! +5");}
    else if (colors.length == 5){score +=5; details.push("WUBRG +5");}
    else if (colors.length == 4){score +=4; details.push("Nephilim colors are sick +4");}
    //I'm too lazy to do individual cases for the three-color pairs right now
    else if (colors.length == 3){score +=3; details.push("Tri-color is awesome man +3");}
    else{
        //my idea is to concatenate the array of card colors and use a lookup table to make the scoring easier.
        //this is because there are 5 colors in MTG. doing these cases by hand would take forever. 
        //WUBRG is formatted in JSON as BGRUW
       const colorScore ={
        "U": -5, //f**k monoblue
        "G": 3,
        "R": -3,
        "W": 0,
        "B": 4,//mono black is cool
        "BG": 6,//Golgari is really neat 
        "BR": 2,
        "BU": -1,
        "BW": -6,//Orzhov is lame
        "GR": 2,
        "GU": 5, //Simic is awesome #swag
        "GW": -1,
        "RU": -4,
        "RW": -4,
        "UW": -10} //Blue/White control is so cancerous
        let C = ""
        //concatenate the array of colors into one string
        colors.forEach(element => {
            C+=element;
        });
        score+= colorScore[C];
        if (colorScore[C] > 0)  details.push(`Color rating: +${colorScore[C]}`)
            else
        details.push(`Color rating: ${colorScore[C]}`)
    }

    //Check the CMC of the card
    let cmc = card.cmc;
    //I think that certain CMCs are better than others so imma use a switch case to check em
    if (cmc>16){score +=100; details.push("ARE YOU CASTING GLEEMAX?? +100");}
    else{
    switch (cmc) { //gonna make all the cases a single line so i can save line space, you're welcome.
        case 0:score +=3; details.push("You can't get a better mana cost than free! +3");break;
        case 1:score +=2; details.push("A one-drop is pretty cool +2");break;
        case 2:score +=3; details.push("Pretty cheap! +3");break;
        case 3:score +=1; details.push("Three cost is nice +1"); break;
        case 4:score +=0; details.push("Four cost is kinda mid. 0");break;
        case 5:score -=5; details.push("Five mana drops are lame -5");break;
        case 6:score +=1; details.push("Six mana? things are getting interesting +1");break;
        case 7:score +=4; details.push("Seven mana? thats enough to proc Ugin's Labrinth! +4");break;
        case 8:score -=1; details.push("Expensive mana cost -1");break;
        case 9:score -=2; details.push("Expensive mana cost -2");break;
        case 10:score +=7; details.push("TEN MANA?? THIS SPELL MUST BE SO GOOD +7");break;
        case 11:score +=5; details.push("ELEVEN MANA?? ARE YOU CASTING ULAGMOG? HOORAY!! +5");break;
        case 12:score +=5; details.push("TWELVE MANA?? THIS CARD MUST BE GOATED +5");break;
        case 13:score +=13; details.push("IS THAT EMRAKUL THE PROMISED END?? +13");break;
        case 14:score -=14; details.push("I don't even think there is a 14-CMC spell dude -14");break;
        case 15:score +=15; details.push("IS THAT EMRAKUL THE AEONS TORN?? +15");break; //I love emrakul
        case 16:score +=3; details.push("Draco is pretty cool +3");break;
        default:
           score-=1; details.push("What is the cmc? -1");
            break;}}//end of the CMC part

        //ranking the card based on it's rarity
        switch (card.rarity) {
            case "rare":score -=1; details.push("Rare card costs a lot of wildcards -1");break;
            case "uncommon":score +=3; details.push("Uncommons are pretty cool +3");break;
            case "common":score -=2; details.push("Lame common -2");break;
            case "mythic":score +=5; details.push("Mythic card! +5");break;
            case "bonus": score+=6; details.push("Bonus rarity sounds even rarer than Mythic! +6");break;
            default:score +=0; details.push("What is the rarity?");break
        }


            //Time to judge the contents of the card's typeline! 
    let subtypes = card.type_line;
    if(subtypes.includes("Creature")){score+=2; details.push("Creatures are pretty cool +2");}
    if(subtypes.includes("Basic")){score+=2; details.push("Can't go wrong with a basic land +2");}
    if(subtypes.includes("Legendary")){score+=1; details.push("Legendary +1");}
    if(subtypes.includes("Token")){score+=3; details.push("Tokens are cool +3");}
    if(subtypes.includes("Artifact")){score+=3; details.push("Artifacts are cool +3");}
    if(subtypes.includes("Instant")){score-=3; details.push("Instants are for nerds -3");}
    if(subtypes.includes("Enchantment")){score-=5; details.push("Enchantments are for losers -5");}
    if(subtypes.includes("Eldrazi")){score+=21; details.push("I love Eldrazi!!!! +21");}
    if(subtypes.includes("Drone")){score+=6; details.push("Drones are so cool! +6");}
    if(subtypes.includes("Processor")){score+=8; details.push("Eldrazi Processor?? Amazing +8");}
    if(subtypes.includes("Merfolk")){score-=8; details.push("Merfolk are so lame -8");}
    if(subtypes.includes("Goblin")){score-=2; details.push("Goblin -2");}
    if(subtypes.includes("Human")){score-=3; details.push("Humans are boring -3");}
    if(subtypes.includes("Dinosaur")){score-=5; details.push("Dinosaurs are lameeee -5");}
    if(subtypes.includes("Nephilim")){score+=15; details.push("NEPHILIM!!!??? +15");}


    if(card.power!=undefined){//if it is a creature then it will have a toughness so I don't need to check for both
        //check out my cool P/T formula:
    let power = Number(card.power);
    let toughness = Number(card.toughness);
    //I gotta check if these are actual valid numbers or else my cardscore will turn out to be NaN (some cards do */*) ex: cantivore
    if(Number.isFinite(power)) {
        let PT = (power + toughness) - (cmc * 2);
        score += PT;
        details.push(`Power/Toughness rating: ${PT}`);
    }
    else details.push("Power/Toughness cannot be evaluated");}

    //checking for keywords in the card now
    let keywordArray = card.keywords; 
    if(keywordArray.length!=undefined && keywordArray.length != 0){//if the card has any keywords
        for(keywords in keywordArray){
            score+=2;//card gets +2 points for every keyword it has!
        }
        details.push(`${keywordArray.length} keywords +${keywordArray.length * 2} `);
    }

    res.render("result.njk",{ //I save all the work by now rendering result.njk into an HTML string and send it as a HTTP response
        cardName: card.name,
        image: card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal, //If the card is double sided, I only send the front-side. Otherwise, send a normal version of the regular card's image.
        score: score,
        details: details
    });
});

app.listen(PORT, "0.0.0.0", () => {console.log(`Server listening on port http://localhost:${PORT}`);});

app.get('/api/getName', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ name: "MTG EricScore™" });
});

app.get('/api/getImage', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.sendFile(logo);
});

app.use((req,res)=>{//404 handler goes last
    res.status(404).sendFile(__dirname+"/public/404.html");
});
app.use((err,req,res,next)=>{//500 handler
    res.status(500).sendFile(__dirname+"/public/500.html");
});
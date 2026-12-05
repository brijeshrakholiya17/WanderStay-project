if (process.env.NODE_ENV != "production") {
    require('dotenv').config();
}

const express = require("express");
const compression = require("compression");
const app = express();
const mongoose = require("mongoose");
const path = require("path");
const ejsMate = require('ejs-mate');
const ExpressError = require("./utils/ExpressError.js");
const Listings = require("./routes/listing.js");
const Reviews = require("./routes/review.js");
const Users = require("./routes/user.js");
const bookingRoutes = require('./routes/booking');
const methodOverride = require('method-override');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const flash = require('connect-flash');
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");

const db_url = process.env.ATLASDB_URL;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(compression());
app.use("/vendor", express.static(path.join(__dirname, "public", "vendor"), { maxAge: "7d", immutable: true }));
app.use(express.static(path.join(__dirname, "/public"), { maxAge: "1d" }));
app.use(express.static(path.join(__dirname, "/assets"), { maxAge: "7d" }));

// Serve the red SVG favicon at the legacy filename so browsers requesting
// "/wanderlust icon.png" will receive the red SVG without needing a PNG binary.
// Serve favicon at a safe URL (no spaces) to avoid URL encoding/cache issues
app.get('/wanderlust-icon.png', (req, res) => {
    return res.sendFile(path.join(__dirname, 'assets', 'compass-fav.svg'));
});
app.use(methodOverride('_method'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.engine('ejs', ejsMate);

main()
    .then((res) => {
        console.log("Connected to MongoDB database successfully");
    })
    .catch((err) => {
        console.log(err);
    })

async function main() {
    try {
        await mongoose.connect(db_url);
    } catch (err) {
        console.error("MongoDB connection failed:", err.message);
    }
}

const store = MongoStore.create({
    mongoUrl: db_url,
    crypto: {
        secret: process.env.SECRET
    },
    touchAfter: 24 * 3600,
});

store.on("error", (err) => {
    console.log("ERROR in MONGO SESSION STORE", err);
})

const sessionOptions = {
    store,
    secret: process.env.SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: {
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true
    }
};

app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req, res, next) => {
    res.locals.success = req.flash('success');
    res.locals.error = req.flash('error');
    res.locals.currUser = req.user;
    next();
})

//Listing route
app.use("/listings", Listings);

//Review route
app.use("/listings/:id/review", Reviews);

// Health check route
app.get('/health', (req, res) => {
    res.status(200).json({ status: "ok" });
});

// Redirect root to listings (home)
app.get('/', (req, res) => {
    return res.redirect('/listings');
});

//Booking route
app.use('/', bookingRoutes);

//User route
app.use("/", Users);

app.all('*', (req, res, next) => {
    next(new ExpressError(404, "Page not Found!"));
})

app.use((err, req, res, next) => {
    let { statusCode = 500, message = "something went wrong" } = err;
    // Check if it's an API request (JSON expected)
    if (req.accepts('json')) {
        return res.status(statusCode).json({ status: 'error', message });
    }
    res.status(statusCode).render("error.ejs", { message });
})

async function startServer() {
    try {
        await mongoose.connect(db_url);

        const PORT = process.env.PORT || 8080;
        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

    } catch (err) {
        console.log("Database connection failed:", err);
    }
}

startServer();

import { lazy, Suspense, useEffect } from 'react';
import { refreshUserRoles } from './services/reviewAccess';

/// Components
import Index from "./jsx";
import { connect, useDispatch } from 'react-redux';
import { Route, Routes, useLocation, useNavigate, useParams, Navigate } from 'react-router-dom';
// action
import { checkAutoLogin, showIdleWarning } from './services/AuthService';
import { isAuthenticated } from './store/selectors/AuthSelectors';
import useIdleTimer from './hooks/useIdleTimer';
import { initializeAccessControl } from './services/AccessControl';
import { rememberRedirect, peekRedirect, clearRedirect } from './services/postLoginRedirect';

/// Style
import "./vendor/bootstrap-select/dist/css/bootstrap-select.min.css";
import "./css/style.css";
import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";

const SignUp = lazy(() => import('./jsx/pages/Registration'));
const KycUpload = lazy(() => import('./jsx/pages/KycUpload'));
const ForgotPassword = lazy(() => import('./jsx/pages/ForgotPassword'));
const KycLogin = lazy(() => import('./jsx/pages/KycLogin'));
const Login = lazy(() => {
    return new Promise(resolve => {
        setTimeout(() => resolve(import('./jsx/pages/Login')), 500);
    });
});

// Reusable preloader — extracted from your original code
const Preloader = (
    <div id="preloader">
        <div className="sk-three-bounce">
            <div className="sk-child sk-bounce1"></div>
            <div className="sk-child sk-bounce2"></div>
            <div className="sk-child sk-bounce3"></div>
        </div>
    </div>
);

function withRouter(Component) {
    function ComponentWithRouterProp(props) {
        let location = useLocation();
        let navigate = useNavigate();
        let params = useParams();

        return (
            <Component
                {...props}
                router={{ location, navigate, params }}
            />
        );
    }
    return ComponentWithRouterProp;
}

// Keeps the requested page (e.g. an email link) before sending a signed-out visitor to /login.
function RedirectToLogin() {
    const location = useLocation();
    rememberRedirect(location.pathname + location.search);
    return <Navigate to="/login" replace />;
}

// Once signed in, /login continues to the remembered page, or the dashboard.
function AfterLogin() {
    const target = peekRedirect('/');
    useEffect(() => { clearRedirect(); }, []);
    return <Navigate to={target} replace />;
}

function App(props) {
    const dispatch = useDispatch();
    const navigate = useNavigate();

    useEffect(() => {
        checkAutoLogin(dispatch, navigate);
        initializeAccessControl();
    }, []);

    // Pick up roles granted or removed since sign-in (e.g. the supervisor role).
    useEffect(() => {
        if (props.isAuthenticated) refreshUserRoles();
    }, [props.isAuthenticated]);

    const handleIdleLogout = () => {
        console.log('User idle for 10 minutes - logging out');
        showIdleWarning(dispatch, navigate);
    };

    useIdleTimer(
        props.isAuthenticated ? handleIdleLogout : () => {},
        600000
    );

    if (props.isAuthenticated) {
        return (
            <Suspense fallback={Preloader}>
                <Routes>
                    {/* Redirect /login back to dashboard if already authenticated */}
                    <Route path='/login' element={<AfterLogin />} />
                    <Route path='/*' element={<Index />} />
                </Routes>
            </Suspense>
        );
    } else {
        return (
            <div className="vh-100">
                <Suspense fallback={Preloader}>
                    <Routes>
                        <Route path='/login' element={<Login />} />
                        <Route path='/forgot-password' element={<ForgotPassword />} />
                        <Route path='/kyc-login' element={<KycLogin />} />
                        <Route path='/kyc_upload/:id' element={<KycUpload />} />
                        {/* Catch-all: redirect unauthenticated users to login */}
                        <Route path='*' element={<RedirectToLogin />} />
                    </Routes>
                </Suspense>
            </div>
        );
    }
}

const mapStateToProps = (state) => {
    return {
        isAuthenticated: isAuthenticated(state),
    };
};

export default withRouter(connect(mapStateToProps)(App));
import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandlerInterceptor } from './error-handler.interceptor';

describe('ErrorHandlerInterceptor', () => {
    let http: HttpClient;
    let mock: HttpTestingController;
    let warn: jasmine.Spy;
    let error: jasmine.Spy;
    let debug: jasmine.Spy;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: ErrorHandlerInterceptor, multi: true },
                provideHttpClientTesting(),
            ],
        });
        http = TestBed.inject(HttpClient);
        mock = TestBed.inject(HttpTestingController);
        warn = spyOn(console, 'warn');
        error = spyOn(console, 'error');
        debug = spyOn(console, 'debug');
    });
    afterEach(() => mock.verify());

    const fail = (body: object | null, status: number, statusText: string) => {
        let passedOn = 0;
        http.get('/api/x').subscribe({ error: e => passedOn = e.status });
        mock.expectOne('/api/x').flush(body, { status, statusText });
        return passedOn;
    };

    it('only notes an endpoint the server does not have (no warning), and still passes the error on', () => {
        expect(fail({ title: 'Not Found', status: 404, detail: 'Not Found' }, 404, 'Not Found')).toBe(404);
        expect(fail(null, 405, 'Method Not Allowed')).toBe(405);
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        expect(debug).toHaveBeenCalledTimes(2);
    });

    it('warns of a real 404 and logs a server error', () => {
        expect(fail({ title: 'NotFound', detail: 'No account a1.' }, 404, 'Not Found')).toBe(404);
        expect(warn).toHaveBeenCalledOnceWith('HTTP 404 Not Found:', jasmine.stringMatching(/\/api\/x$/));
        expect(fail(null, 503, 'Unavailable')).toBe(503);
        expect(error).toHaveBeenCalledOnceWith('HTTP 503 Server Error:', jasmine.stringMatching(/\/api\/x$/));
    });
});

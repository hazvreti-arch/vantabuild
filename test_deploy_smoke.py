import unittest
import app


class DeploySmokeTests(unittest.TestCase):
    def test_app_imports_and_home_route(self):
        self.assertIsNotNone(app.app)
        response = app.app.test_client().get('/')
        self.assertEqual(response.status_code, 200)

    def test_templates_and_static_are_configured(self):
        self.assertTrue(app.app.template_folder)
        self.assertTrue(app.app.static_folder)


if __name__ == '__main__':
    unittest.main()

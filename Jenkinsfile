pipeline {
    agent {
        label 'Ancile-UAT'
    }

    options {
        timestamps()
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
    }

    environment {
        REPO_URL = 'https://bitbucket.org/Indus_Net/ancilefrontend.git'
        SOURCE_BRANCH = 'pre-prod'
        DEPLOY_DIR = '/var/www/ancilefrontend'
        RELEASES_DIR = '/var/www/ancilefrontend-releases'
        ENV_FILE = '/home/ubuntu/Application/ancilefrontend/.env.uat'
    }

    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                git branch: "${SOURCE_BRANCH}",
                    credentialsId: 'bitbucket-ancile',
                    url: "${REPO_URL}"
            }
        }

        stage('Prepare UAT Environment') {
            steps {
                sh '''
                    set -eu

                    test -r "$ENV_FILE" || {
                        echo "ERROR: UAT environment file is missing or unreadable"
                        exit 1
                    }

                    cp "$ENV_FILE" .env.uat
                    chmod 600 .env.uat
                    echo "UAT environment file prepared"
                '''
            }
        }

        stage('Install Dependencies') {
            steps {
                sh '''
                    set -eu
                    node -v
                    npm -v
                    npm ci
                '''
            }
        }

        stage('Build UAT') {
            steps {
                sh 'npm run build:uat'
            }
        }

        stage('Validate Build') {
            steps {
                sh '''
                    set -eu

                    test -s dist/index.html || {
                        echo "ERROR: dist/index.html is missing or empty"
                        exit 1
                    }

                    echo "Build validation successful"
                    find dist -maxdepth 2 -type f | head -50
                '''
            }
        }

        stage('Prepare Release') {
            steps {
                sh '''
                    set -eu

                    RELEASE_ID="$(date +%Y%m%d%H%M%S)-${BUILD_NUMBER}"
                    RELEASE_PATH="$RELEASES_DIR/$RELEASE_ID"

                    mkdir -p "$RELEASES_DIR"
                    mkdir "$RELEASE_PATH"
                    cp -a dist/. "$RELEASE_PATH"/

                    test -s "$RELEASE_PATH/index.html" || {
                        echo "ERROR: Release index.html is missing"
                        exit 1
                    }

                    printf '%s\\n' "$RELEASE_PATH" > release-path.txt
                    echo "Release prepared successfully: $RELEASE_PATH"
                '''
            }
        }

        stage('Deploy') {
            steps {
                sh '''
                    set -eu

                    RELEASE_PATH="$(cat release-path.txt)"

                    test -s "$RELEASE_PATH/index.html" || {
                        echo "ERROR: Release index.html is missing"
                        exit 1
                    }

                    sudo -n /usr/local/sbin/deploy-ancile-uat "$RELEASE_PATH"
                '''
            }
        }
    }

    post {
        success {
            echo 'Ancile UAT deployment completed successfully.'
        }

        failure {
            echo 'Pipeline failed. Review Console Output.'
            echo 'Build failures do not modify the existing website.'
        }

        always {
            echo 'Pipeline execution finished.'
        }
    }
}
